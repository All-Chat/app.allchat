/** {{1}}, {{name}}, {{customer_name}}, {name} … in something a team member types. */
const NAME_BOX = /\{\{\s*(?:1|name|(?:customer|contact|first|full)[_ ]?name)\s*\}\}|\{name\}/gi;

export const hasNameBox = (text: string) => text.search(NAME_BOX) >= 0;
export const fillName = (text: string, name: string) => text.replace(NAME_BOX, () => name.trim() || "there");

/** Text worth previewing: it has WhatsApp formatting or a name box. */
export const needsPreview = (text: string) => hasNameBox(text) || /([*_~`])\S[\s\S]*?\1/.test(text) || /^(>|[-*] |\d+\. )/m.test(text);

/**
 * Template text as the customer got it. `values` are what was really sent; when they were not
 * saved (older messages), the first box or a "name" box shows the person's name.
 */
export function fillTemplate(text: string, values: string[] | undefined, name: string) {
  const order: string[] = [];
  return text.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (box, key: string) => {
    if (!order.includes(key)) order.push(key);
    const value = values?.[/^\d+$/.test(key) ? Number(key) - 1 : order.indexOf(key)];
    if (value) return value;
    return name.trim() && (key === "1" || /name/i.test(key)) ? name.trim() : box;
  });
}
