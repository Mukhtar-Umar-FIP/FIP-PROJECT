from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, UploadFile

from app.api.deps import GeneratorDep, get_current_user
from app.core.config import get_settings
from app.schemas.generation import (
    DocumentGenerationResponse,
    DocumentInfo,
    ExtractedDocument,
    GenerationOptions,
)
from app.services.document_processor import ExtractedText, extract_upload

# Signed-in users only: uploads use server resources and generation spends AI credit.
router = APIRouter(prefix="/documents", tags=["documents"], dependencies=[Depends(get_current_user)])

UploadField = Annotated[UploadFile, File(description="A PDF or TXT file, up to the upload limit (10 MB by default).")]


async def _extract(file: UploadFile) -> ExtractedText:
    try:
        return await extract_upload(file, get_settings())
    finally:
        await file.close()  # deletes Starlette's temporary file, if it spooled one


def _info(doc: ExtractedText) -> DocumentInfo:
    return DocumentInfo(
        filename=doc.filename,
        file_type=doc.file_type,
        pages=doc.pages,
        characters=doc.characters,
        words=doc.words,
        truncated=doc.truncated,
    )


@router.post("/extract", response_model=ExtractedDocument, summary="Extract text from a PDF or TXT file")
async def extract_document(file: UploadField) -> ExtractedDocument:
    doc = await _extract(file)
    return ExtractedDocument(**_info(doc).model_dump(), text=doc.text)


@router.post(
    "/generate",
    response_model=DocumentGenerationResponse,
    summary="Generate flashcards from a PDF or TXT file",
    description=(
        "Extracts the file's text, selects the most useful passages with TF-IDF when the document is long, "
        "and generates draft flashcards. Options are sent as multipart form fields next to the file."
    ),
)
async def generate_from_document(
    file: UploadField,
    options: Annotated[GenerationOptions, Form()],
    generator: GeneratorDep,
) -> DocumentGenerationResponse:
    doc = await _extract(file)
    result = await generator.generate(doc.text, options)
    return DocumentGenerationResponse(**result.model_dump(), document=_info(doc))
