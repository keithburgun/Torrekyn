/** Where the trained turn judge waits until it's first used. It imports nothing, so it's always loaded before whoever hands the judge over (valueModel.ts) or reads it (value.ts), whatever order the rest loads in. */
export const valueStore: { raw: unknown } = { raw: undefined };
