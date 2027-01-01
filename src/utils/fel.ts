// Felets text, för den som får det från en arbetare
export const errorText = (error: unknown) => error instanceof Error ? error.message : String(error);
