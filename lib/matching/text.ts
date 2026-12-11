// The worker and offline evaluator must hash/embed exactly the same public input.
export function scrubbedMatchingText(title: string, summary: string) {
  return `${title}\n${summary}`
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\u2060\uFEFF]/gu, "")
    .replace(/\b(?:[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s<>()]+/giu, " ")
    .replace(/[\p{L}\p{N}._%+\-]+@[\p{L}\p{N}.\-]+/gu, " ")
    .replace(
      /\b(?:[a-z0-9-]+\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]+)(?![a-z0-9-])(?:[/?#][^\s<>()]*)?/giu,
      " "
    )
    .replace(
      /(?<!\w)(?:student|staff|employee|registration|reg|index|enrol(?:l)?ment)\s*(?:id|no\.?|number|code|#|:)\s*[:#-]?\s*(?=[a-z0-9/_-]*\d)[a-z0-9]+(?:[-_/][a-z0-9]+)*/giu,
      " "
    )
    .replace(
      /(?<![\p{L}\p{N}])(?:\(?(?:\+94|0094|94|0)\)?[ .-]*(?:\(?0\)?[ .-]*)?(?:\(?\d{2}\)?[ .-]*)\d(?:[ .-]*\d){6}|\+\d(?:[ .()\-]*\d){7,14}|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4})(?!\d)/gu,
      " "
    )
    .replace(
      /\b(?:cohnd|hnd|nibm|stu(?:dent)?|staff|emp|sid|reg|id)[-_/]?(?=[a-z0-9/_-]*\d)[a-z0-9]+(?:[-_/][a-z0-9]+)*\b/giu,
      " "
    )
    .replace(
      /\b(?=[a-z0-9/_-]*[a-z])(?=(?:[a-z/_-]*\d){5})[a-z0-9]+(?:[-_/][a-z0-9]+)*\b/giu,
      " "
    )
    .replace(/\p{Nd}{6,}/gu, " ")
    .replace(/\s+/gu, " ")
    .trim()
}

export function matchingEmbeddingInput(title: string, summary: string) {
  const text = scrubbedMatchingText(title, summary)
  return /[\p{L}\p{N}]/u.test(text) ? text : "Campus item"
}
