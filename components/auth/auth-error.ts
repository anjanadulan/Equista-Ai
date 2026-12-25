import type { MessageKey } from "@/lib/i18n/messages"

/** The sign-in service names a problem in one of two spellings, depending on where it was caught. */
const known: Partial<Record<string, MessageKey>> = {
  INVALID_EMAIL_OR_PASSWORD: "account.wrongEmailOrPassword",
  invalid_credentials: "account.wrongEmailOrPassword",
  USER_ALREADY_EXISTS: "account.emailAlreadyUsed",
  USER_ALREADY_EXISTS_USE_ANOTHER_EMAIL: "account.emailAlreadyUsed",
  user_already_exists: "account.emailAlreadyUsed",
  email_exists: "account.emailAlreadyUsed",
  PASSWORD_TOO_SHORT: "account.thePasswordMustContain8To128",
  PASSWORD_TOO_LONG: "account.thePasswordMustContain8To128",
  weak_password: "account.thePasswordMustContain8To128",
}

/** The service's own text is English only, so its code picks one of ours. */
export function authErrorKey(
  error: { code?: string; status?: number },
  otherwise: MessageKey
): MessageKey {
  if (error.status === 429) return "account.tooManyTries"
  return known[error.code ?? ""] ?? otherwise
}
