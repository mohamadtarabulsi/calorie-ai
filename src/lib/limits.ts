/** Kept in step with the server's limits in src/server/handler.ts. */
export const MAX_TEXT = 500;
/** The free-text field on the estimate screen. */
export const MAX_HINT = 200;
/** What the server accepts as a hint: the field plus the food-weight sentence in front of it. */
export const MAX_HINT_SENT = MAX_HINT + 80;
