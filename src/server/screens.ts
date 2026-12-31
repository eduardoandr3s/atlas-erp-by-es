// Pantallas de sociedad y permiso que exige cada una. Es la fuente de la autorización de la pantalla: companyPage lo
// comprueba en cada petición y el menú se deriva de aquí. Sin dependencias de Next.js para probarlo con node:test.
// Ver openspec/changes/archive/2026-12-31-add-contextual-navigation/design.md.

export type EffectivePermission = { code: string; branch_code: string | null };

// El permiso no tiene valor por defecto: null declara de forma expresa que basta la membresía activa.
export type Screen = { readonly path: `/${string}`; readonly label: string; readonly permission: string | null };

export type MenuEntry = { path: string; label: string; current: boolean };

export const screens = {
  workspace: { path: "/workspace", label: "Área de trabajo", permission: null },
  access: { path: "/access", label: "Accesos", permission: "access.manage" },
} as const satisfies Record<string, Screen>;

// Un permiso de delegación abre la pantalla si se tiene en alguna. No autoriza a operar en otra: cada módulo exige el
// permiso en la delegación del recurso.
export function canOpen(screen: Screen, permissions: readonly EffectivePermission[]): boolean {
  return screen.permission === null || permissions.some((permission) => permission.code === screen.permission);
}

export function menuFor(permissions: readonly EffectivePermission[], current: Screen, all: readonly Screen[] = Object.values(screens)): MenuEntry[] {
  return all.filter((screen) => canOpen(screen, permissions)).map(({ path, label }) => ({ path, label, current: path === current.path }));
}
