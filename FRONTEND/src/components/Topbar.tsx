import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Inserta el título y las acciones de cada página en la barra superior. */
export function Topbar({ children }: { children: ReactNode }) {
  const [el, setEl] = useState<HTMLElement | null>(null);
  useEffect(() => setEl(document.getElementById("topbar-slot")), []);
  return el ? createPortal(children, el) : null;
}
