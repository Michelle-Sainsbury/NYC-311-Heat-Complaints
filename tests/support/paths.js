// Resolves files inside installed packages without relying on package "exports".
import { fileURLToPath } from "node:url";
export const pkgFile = (rel) => fileURLToPath(new URL(`../node_modules/${rel}`, import.meta.url));
