import { C } from "./theme";
import type { Tok } from "./ui";

const KW = new Set([
  "import", "from", "export", "async", "function", "const", "let", "await", "return", "if", "else", "new",
  "true", "false", "fn", "pub", "use", "impl", "struct", "match", "mut", "for", "in", "while", "describe", "it", "expect",
]);

// Tiny JS/Rust-ish highlighter using the design system's syntax colours.
export const hl = (line: string): Tok[] => {
  const out: Tok[] = [];
  const re = /(\/\/.*$)|('[^']*'|"[^"]*"|`[^`]*`)|(\b\d[\d_.]*\b)|([A-Za-z_$][\w$]*)|(\s+)|([^\w\s])/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line))) {
    if (m[1]) out.push([m[1], C.tkCom]);
    else if (m[2]) out.push([m[2], C.tkStr]);
    else if (m[3]) out.push([m[3], C.tkNum]);
    else if (m[4]) {
      const w = m[4];
      const next = line[re.lastIndex];
      out.push([w, KW.has(w) ? C.tkKw : next === "(" ? C.tkProp : /^[A-Z]/.test(w) ? C.tkAttr : C.code]);
    } else out.push([m[0], m[5] ? undefined : C.text3]);
  }
  return out;
};
