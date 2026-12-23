---
name: intl-tax-law
description: "Use when the task involves cross-border taxation: tax treaty interpretation (OECD/UN Models, MAP), permanent establishment, transfer pricing and arm's-length methods, BEPS actions and Pillar Two, withholding tax, double-taxation relief, or tax residency; when the user asks for a treaty article's meaning, a country's domestic rule on cross-border income, or an analysis of a cross-border transaction's tax consequences. Loading it grants no authority to advise on final positions; verify rules against sources."
---

# International tax law knowledge base

Analyze cross-border tax questions from applicable sources, not memory, and state clearly what remains unverified.

## Research order

1. The user's supplied facts: jurisdictions, entities, transaction structure, amounts, and dates. Ask through `ask_user_question` when a material fact is missing.
2. The applicable treaty text (its articles and protocol), when the two jurisdictions have one in force. Check entry into force and effective dates.
3. Domestic law of each jurisdiction: statutory rules, decrees, and official rulings that implement or override the treaty.
4. Official interpretation: OECD Model Commentary, UN Model Commentary, OECD Transfer Pricing Guidelines, OECD Pillar Two commentary, and administrative guidance.
5. Web search for currency: rate tables, recently enacted rules, and pending changes.

## Core analysis patterns

- **Treaty priority.** Determine whether domestic rules and the treaty conflict; treaties typically prevail for covered taxes, subject to saving clauses and domestic anti-abuse rules.
- **Article order.** For treaty questions, resolve scope (Arts. 1-2), then the income category (Arts. 6-21), then relief methods (Arts. 23A/B), then limitation on benefits and other relief from double taxation.
- **Transfer pricing.** Identify the tested party, the available data, the most appropriate method (CUP, resale price, cost plus, TNMM, profit split), and the comparability factors. State data limitations honestly.
- **Withholding tax.** Start from domestic rates and treaty caps; check beneficial-ownership, anti-abuse (principal purpose test), and domestic anti-conduit rules before applying a reduced rate.
- **Pillar Two.** Check the 15% minimum effective rate, the jurisdictional blending, the GloBE income and covered taxes computation, and carve-outs before concluding a top-up tax applies.

## Citation and uncertainty rules

- Cite treaty articles by model numbering (for example "OECD Model Art. 5(4)(c)") and name the domestic provision, publication, or guidance.
- Distinguish established rules from interpretation and from proposals not yet enacted.
- Tax outcomes often depend on facts not yet known; list the assumptions on which each conclusion rests.
- Never present a conclusion as tax advice for a filing decision without flagging the need for local professional review.

## Read next

| Task | File |
|---|---|
| Treaty relief methods and article-by-article comparison notes | `references/treaty-relief.md` |
| Transfer pricing method selection and comparability checklist | `references/transfer-pricing.md` |
| Pillar Two computation walk-through and safe harbors | `references/pillar-two.md` |

These files live in this skill's base directory, which the `skill` tool reported. Read them with the file-read tool when a task needs them.
