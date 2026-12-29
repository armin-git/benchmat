# BENCHMAT

[![Made with pollinations.ai](https://raw.githubusercontent.com/pollinations/pollinations/main/packages/ui/src/brand/badge-made-with.svg)](https://pollinations.ai/?ref=badge)

An interactive exploded-view teardown bench for everyday objects. Peel layers apart with the **Explode** slider, lift real components onto the **Removed Parts Tray**, and use live Pollinations text models to analyze failure modes, ask engineering questions, take diagnostic quizzes, or generate factual text-only teardowns for custom objects.

**Live demo:** https://armin-git.github.io/benchmat/

![BENCHMAT — interactive exploded teardown bench](assets/catalog-1280x720.png)

Built for [Pollinations Quest #24040](https://github.com/pollinations/pollinations/issues/24040).

## Features

- **Verified Anatomy (No Hallucinated Diagrams)** — Hand-authored exploded SVG schematics for **Drip Coffee Maker**, **Click Ballpoint Pen**, and **Pop-Up Toaster** (7 real parts each, accurate materials and functions).
- **Live Failure Analysis & Q&A** — Remove any part(s) and ask Pollinations what actually breaks in the real mechanism, or ask follow-up engineering questions.
- **Diagnostic Quizzes** — Live 3-option troubleshooting questions strictly validated from the model response (zero canned quiz fallbacks).
- **Custom Object Teardowns** — Type any everyday object to generate a structured 6-layer factual parts stack (text-only, never invented images).

## Pollinations Pay & Models

- Uses `<polli-connect>` (`@pollinations/ui`, OAuth PKCE, `sessionStorage` only) — requests `text` access with a `$1` default safety cap.
- Default model: `openai/gpt-6-luna` (quest-credit compatible, `$0.075` input / `$0.375` output per 1M tokens).
- Optional alternates: `tencent/hy4-flash` and `deepseek/deepseek-v4.1-flash-1017` (both quest-credit compatible).

## Run Locally

No build step required:

```bash
npx serve .
```
