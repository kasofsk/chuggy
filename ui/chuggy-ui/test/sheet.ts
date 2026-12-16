export const sheetNarrowCondition = "(max-width: 40em)";

export const sheetPageNarrowCondition = `page ${sheetNarrowCondition}`;

export const sheetCoarseCondition = "(pointer: coarse)";

export function sheetRules(
  text: string,
  conditions: readonly string[],
): readonly CSSStyleRule[] {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  const rules: CSSStyleRule[] = [];
  const walk = (list: CSSRuleList): void => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSStyleRule) rules.push(rule);
      else if (
        rule instanceof CSSContainerRule ||
        rule instanceof CSSMediaRule
      ) {
        if (conditions.includes(rule.conditionText)) walk(rule.cssRules);
      } else if (rule instanceof CSSGroupingRule) walk(rule.cssRules);
    }
  };
  walk(sheet.cssRules);
  return rules;
}

export function sheetConditioned(
  text: string,
  kind: typeof CSSContainerRule | typeof CSSMediaRule,
): readonly CSSStyleRule[] {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  const held: CSSStyleRule[] = [];
  const walk = (list: CSSRuleList, under: boolean): void => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSStyleRule) {
        if (under) held.push(rule);
      } else if (rule instanceof CSSGroupingRule)
        walk(rule.cssRules, under || rule instanceof kind);
    }
  };
  walk(sheet.cssRules, false);
  return held;
}

export function sheetDeclared(
  rules: readonly CSSStyleRule[],
  element: Element,
  property: string,
): string {
  let declared = "";
  for (const rule of rules) {
    const value = rule.style.getPropertyValue(property);
    if (value !== "" && element.matches(rule.selectorText)) declared = value;
  }
  return declared;
}
