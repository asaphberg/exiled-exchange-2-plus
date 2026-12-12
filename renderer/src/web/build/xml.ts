/**
 * Minimal XML reader for Path of Building files (elements, attributes,
 * text, comments, CDATA). Enough for PoB's own output, not a general parser.
 */
export interface XmlNode {
  name: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ENTITIES: Record<string, string> = {
  lt: "<",
  gt: ">",
  amp: "&",
  quot: '"',
  apos: "'",
};

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (match, code: string) => {
    if (code[0] === "#") {
      const num =
        code[1] === "x" || code[1] === "X"
          ? parseInt(code.slice(2), 16)
          : parseInt(code.slice(1), 10);
      return Number.isFinite(num) ? String.fromCodePoint(num) : match;
    }
    return ENTITIES[code] ?? match;
  });
}

export function parseXml(source: string): XmlNode {
  const root: XmlNode = { name: "#root", attrs: {}, children: [], text: "" };
  const stack: XmlNode[] = [root];
  let pos = 0;

  while (pos < source.length) {
    const lt = source.indexOf("<", pos);
    const textEnd = lt === -1 ? source.length : lt;
    if (textEnd > pos) {
      stack[stack.length - 1].text += decodeEntities(source.slice(pos, textEnd));
    }
    if (lt === -1) break;

    if (source.startsWith("<!--", lt)) {
      const end = source.indexOf("-->", lt + 4);
      pos = end === -1 ? source.length : end + 3;
    } else if (source.startsWith("<![CDATA[", lt)) {
      const end = source.indexOf("]]>", lt + 9);
      stack[stack.length - 1].text += source.slice(
        lt + 9,
        end === -1 ? source.length : end,
      );
      pos = end === -1 ? source.length : end + 3;
    } else if (source.startsWith("<?", lt) || source.startsWith("<!", lt)) {
      const end = source.indexOf(">", lt);
      pos = end === -1 ? source.length : end + 1;
    } else if (source[lt + 1] === "/") {
      const end = source.indexOf(">", lt);
      if (stack.length > 1) stack.pop();
      pos = end === -1 ? source.length : end + 1;
    } else {
      // opening tag: find its end, skipping ">" inside quoted attributes
      let i = lt + 1;
      let quote: string | null = null;
      while (i < source.length) {
        const ch = source[i];
        if (quote) {
          if (ch === quote) quote = null;
        } else if (ch === '"' || ch === "'") {
          quote = ch;
        } else if (ch === ">") {
          break;
        }
        i++;
      }
      let inner = source.slice(lt + 1, i);
      const selfClosing = inner.endsWith("/");
      if (selfClosing) inner = inner.slice(0, -1);

      const nameMatch = /^[^\s/>]+/.exec(inner);
      const node: XmlNode = {
        name: nameMatch ? nameMatch[0] : "",
        attrs: {},
        children: [],
        text: "",
      };
      const attrRe = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
      let m: RegExpExecArray | null;
      while ((m = attrRe.exec(inner))) {
        node.attrs[m[1]] = decodeEntities(m[3] ?? m[4] ?? "");
      }
      stack[stack.length - 1].children.push(node);
      if (!selfClosing) stack.push(node);
      pos = i + 1;
    }
  }
  return root;
}

export function child(node: XmlNode | undefined, name: string) {
  return node?.children.find((c) => c.name === name);
}

export function childrenNamed(node: XmlNode | undefined, name: string) {
  return node?.children.filter((c) => c.name === name) ?? [];
}
