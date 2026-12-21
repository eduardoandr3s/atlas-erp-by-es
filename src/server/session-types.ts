declare const validated: unique symbol;

// Sesión cuya identidad confirmó Supabase Auth en esta petición. Solo la construye src/server/auth.ts;
// el adaptador de la base exige este tipo (SR-D-07).
export type ValidatedSession = { readonly userId: string; readonly [validated]: true };
