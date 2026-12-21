import "server-only";

import { LoginLimiter } from "./login-limiter.ts";

// Una única instancia por proceso, también tras recargas en desarrollo. Solo válida en local: un despliegue
// exige un almacén compartido (condiciones previas al despliegue).
const holder = globalThis as typeof globalThis & { atlasLoginLimiter?: LoginLimiter };
export const loginLimiter = (holder.atlasLoginLimiter ??= new LoginLimiter());
