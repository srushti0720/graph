export const ACCENT_PALETTE = [
  { strong: "#6258c7", soft: "#e6e3ff", ink: "#3d367f" },
  { strong: "#168f7a", soft: "#d9f3eb", ink: "#155f54" },
  { strong: "#c76444", soft: "#f9dfd5", ink: "#82412e" },
  { strong: "#a4548e", soft: "#f4dff0", ink: "#713b64" },
  { strong: "#667f35", soft: "#e5efd3", ink: "#485c27" },
] as const;

export function getAccent(index: number) {
  return ACCENT_PALETTE[index % ACCENT_PALETTE.length];
}

