# Prompts

Every prompt the minds are given is a file here, so the repo shows exactly what they were told.

| File | Used for | Changes during a run? |
|---|---|---|
| `common.md` | The frozen part every mind shares: how the desk works and the hard rules | No |
| `roles/<role>.md` | The frozen part for one role | No |
| `generation0.md` | The trainable part ("strategy") every founding mind starts with: one generic line | Yes — births rewrite it, one mind at a time |
| `wake.md` | The question asked of every mind at every step: a one-line thought, then yes or no | No |
| `act.md` | The instruction to the mind that won the step | No |
| `mutate.md` | How a child of the richest mind gets its strategy | No |
| `amend.md` | How a failed mind's strategy is rewritten | No |

A mind's full prompt is `common.md` + its role file + its tool's description (from `src/desk/tools/`) + its
strategy. Only the strategy is inherited and changed, and every version is hashed onto the `lineage` topic.

`{{name}}` marks a value filled in by `src/model/prompts.ts`.

The wake-up question and the two birth instructions follow the paper's ("Economy of Minds", arXiv 2606.02859,
`base/prompts.py` in its code): a yes/no "should you take action given the current state?", a mutation that adds
one general-purpose skill, and an amendment written from the failure with no specifics. The wording here is ours.

Our wake-up also asks for a one-line thought before the yes or no: the `decide` tool's fields are `thought`, then
`act`, and a strict tool call writes its fields in schema order, so the decision comes after the thought. A run then
records what each mind was thinking at each step (`calls.jsonl`, and the published traces); the engine reads only
the yes or no. Runs 1 to 3 were played without it.
