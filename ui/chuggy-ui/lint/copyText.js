const copyAttributes = new Set([
  "alt",
  "aria-description",
  "aria-label",
  "aria-placeholder",
  "aria-roledescription",
  "aria-valuetext",
  "label",
  "placeholder",
  "title",
]);

const letter = /\p{L}/u;

function copySpelled(expression) {
  if (expression.type === "Literal")
    return (
      typeof expression.value === "string" && letter.test(expression.value)
    );
  if (expression.type === "TemplateLiteral")
    return expression.quasis.some((quasi) =>
      letter.test(quasi.value.cooked ?? ""),
    );
  return false;
}

const noLiteralText = {
  meta: {
    type: "problem",
    docs: {
      description:
        "copy a reader is shown comes from the catalog, not a literal",
    },
    messages: {
      text: "text a reader is shown comes from the copy catalog",
      attribute:
        "`{{name}}` is shown to a reader, so its text comes from the copy catalog",
    },
    schema: [],
  },
  create(context) {
    return {
      JSXText(node) {
        if (letter.test(node.value))
          context.report({ node, messageId: "text" });
      },
      JSXExpressionContainer(node) {
        const parent = node.parent;
        if (parent.type === "JSXElement" || parent.type === "JSXFragment") {
          if (copySpelled(node.expression))
            context.report({ node, messageId: "text" });
        }
      },
      JSXAttribute(node) {
        const name =
          node.name.type === "JSXIdentifier" ? node.name.name : undefined;
        if (name === undefined || !copyAttributes.has(name)) return;
        const value = node.value;
        if (value === null) return;
        const expression =
          value.type === "JSXExpressionContainer" ? value.expression : value;
        if (copySpelled(expression))
          context.report({ node, messageId: "attribute", data: { name } });
      },
    };
  },
};

export const copyPlugin = { rules: { "no-literal-text": noLiteralText } };
