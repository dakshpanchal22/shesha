# Documentation

Five documents, one rule.

| Document | Answers |
|---|---|
| [PRODUCT.md](../PRODUCT.md) | What this is, who it is for, what it refuses to be |
| [ARCHITECTURE.md](../ARCHITECTURE.md) | How the layers talk, where each boundary is, what each layer is forbidden to do |
| [DATA.md](../DATA.md) | Where every number on screen comes from, and what its source cannot tell you |
| [ROADMAP.md](../ROADMAP.md) | Milestones, each with the proof that closes it |
| [CHANGELOG.md](../CHANGELOG.md) | What changed, when, and why |

## The rule

**No number appears on screen that DATA.md cannot trace to a source. If a panel shows
something these documents cannot explain, the panel is wrong.**

The same rule runs the other way: if a document claims something the code does not do, the
document is wrong and the disagreement is a defect to report, not to smooth over.

## How these documents stay true

- Every document opens with a `verified against` line naming the commit and the date it was
  checked. A document whose line is behind the code is out of date by definition, whatever it
  says.
- Claims carry their evidence: a file path and function, a command and its output, a live
  response with its timestamp. A claim with no evidence does not belong in these pages.
- Things the author could not check are listed as unchecked, with the reason. ARCHITECTURE.md
  has a section for it, DATA.md has a section for it, and neither is allowed to shrink by
  quietly turning an unknown into an assumption.
- Defects found while writing documentation are reported in DATA.md under "Defects found while
  writing this document", numbered, with the observation that shows them. Documenting a system
  honestly means writing down what is wrong with it.

## Who writes what

Documentation is a deliverable, not an afterthought, and it is owned separately from the code
so that it describes what the code does rather than what its author intended. The documentation
owner does not edit the builder's code: defects are proposed, with evidence, and the builder
decides.

## A check worth building

The roadmap's M8 closes with a documentation check that fails when a document's `verified
against` commit is behind the code it describes. Until that exists, the check is a person
reading the `verified against` lines on every change that touches a number, a source or a
boundary.
