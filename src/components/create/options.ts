import type { CardCount, CardType, Difficulty, GenerationFocus } from "@/types"
import type { ChoiceOption } from "@/components/shared/choice-cards"
import type { SegmentOption } from "@/components/shared/segmented-control"

export const COUNT_OPTIONS: SegmentOption<`${CardCount}`>[] = [
  { value: "5", label: "5" },
  { value: "10", label: "10" },
  { value: "15", label: "15" },
  { value: "20", label: "20" },
]

export const DIFFICULTY_OPTIONS: SegmentOption<Difficulty>[] = [
  { value: "easy", label: "Easy", description: "Recall of key facts and terms" },
  { value: "medium", label: "Medium", description: "Understanding and description" },
  { value: "hard", label: "Hard", description: "Explanation and application" },
]

export const CARD_TYPE_OPTIONS: ChoiceOption<CardType>[] = [
  { value: "qa", label: "Questions & Answers", description: "Direct questions that test recall and understanding." },
  { value: "definitions", label: "Definitions", description: "A term on the front, its meaning on the back." },
  { value: "mixed", label: "Mixed", description: "A balance of questions and definitions." },
]

export const FOCUS_OPTIONS: SegmentOption<GenerationFocus>[] = [
  { value: "concepts", label: "Concepts" },
  { value: "balanced", label: "Balanced" },
  { value: "details", label: "Details" },
]
