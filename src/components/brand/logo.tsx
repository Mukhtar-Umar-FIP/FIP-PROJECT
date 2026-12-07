import { cn } from "@/lib/utils"

/** Vector version of the FlashGen "spark" mark — two swept wings forming an F, plus a spark. */
export function LogoMark({ className, title }: { className?: string; title?: string }) {
  return (
    <svg
      viewBox="226 366 280 240"
      className={cn("size-7 text-primary", className)}
      fill="currentColor"
      role={title ? "img" : undefined}
      aria-hidden={title ? undefined : true}
      aria-label={title}
    >
      <path d="M255 513C266 474 273 446 287 421C302 395 327 378 362 378H497C501 378 503 381 502 385L496 403C484 434 462 456 422 460H343C303 462 276 480 255 513Z" />
      <path d="M239 594C249 558 256 532 268 512C283 489 304 477 332 477H436C440 477 442 480 441 484L436 498C426 526 405 545 372 546H342C329 568 302 594 262 594H239Z" />
      <path d="M457 527C460 549 468 560 491 565C468 570 460 581 457 602C454 581 446 570 423 565C446 560 454 549 457 527Z" />
    </svg>
  )
}

export function Logo({ className, markClassName }: { className?: string; markClassName?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark className={markClassName} />
      <span className="text-[17px] font-semibold tracking-[-0.02em] text-foreground">
        Flash<span className="text-primary">Gen</span>
      </span>
    </span>
  )
}
