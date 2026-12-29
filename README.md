# LoLR TaxLexis Harness

**[English](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/blob/main/README.md)　·　[简体中文](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/blob/main/README.zh.md)　·　[日本語](README.ja.md)**　·　Beta v0.8

> **[下载 · Download · ダウンロード](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/releases/latest)**  
> **Windows or Mac** · Choose one installer for your computer. Skip “Source code”.

**Has your bank asked where you’re a tax resident?** Try a sample letter to see which details you still need to check. You can view the example without a model download or an API key.

<p align="center"><img src="./taxlexis-bank-letter.jpg" width="600" alt="From a sample bank letter to a checklist. Harness includes a closed-source Engine and uses the TaxLexis model as needed. GGUF files contain weights only. The 56.7B design covers reasoning, knowledge and memory. RSI updates are reviewed, tested and approved offline."></p>

1. **Open the sample.** Start a chat, choose **International Tax Mode**, then open **CRS Filing Assistant** and select the [sample bank letter](#quick-start).
2. **Review the fields.** Look for details that need checking. You can stop here. To submit the checklist or ask a follow-up question, first [select a model](#models) in the chat.

**Already use a model service?** Connect it in **Settings → Models**. To run a model locally, choose one compatible file from [Hugging Face](https://huggingface.co/LoLR-AI/LoLR-TaxLexis-beta-v0.8/tree/main) or [ModelScope](https://www.modelscope.cn/models/LoLRAI/LoLR-TaxLexis-beta-v0.8/files).

**[Get help](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues)** · Anyone can read the questions. Sign in to GitHub to post. Tell us your operating system and where you got stuck. Use fictional details and keep tax IDs, bank letters and keys private.

The desktop app includes the closed-source LoLR TaxLexis (Engine). The model weights have their own license. [Developer guide](#run-from-source) · [Licenses](#license)

---

English | [中文](README.zh.md)

[Quick start](#quick-start) · [TaxEngine](#taxengine) · [Run from source](#run-from-source) · [Contributing](#contributing) · [License](#license)

**An international tax AI workbench for cross-border families, tax and finance professionals, students, educators, and researchers.**

If you live and work in two places, how do you determine where you’re a tax resident? When your bank sends you a Common Reporting Standard (CRS) self-certification form, which fields do you still need to verify? LoLR TaxLexis Harness turns questions like these into a checklist that explains **what each assessment is based on, what you still need to verify, and what to do next**. You can correct the facts and ask follow-up questions as you go.

The workbench is built on [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness). In **International Tax Mode**, LoLR TaxEngine checks the facts, applicable rules, and calculations. With your permission, it can call on LoLR TaxLexis or another compatible model of your choice to interpret context or compare options.

> **First time here?** Try the sample data without signing in to a LoLR account or entering personal identification details. Browsing the examples and selecting options won’t call a large language model (LLM). Before submitting a checklist, [select an available model in the workbench](#models).

<a id="quick-start"></a>

## Quick start

On the [Releases page](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/releases/latest), choose a desktop build for your operating system that includes TaxEngine. If you already have the client installed, try the example below. Developers can also [run the workbench from source](#run-from-source).

### Try it with a letter from your bank

Suppose you receive a letter from your bank in Hong Kong asking you to update your jurisdictions of tax residence and tax identification numbers (TINs). You’ve sent the information and are waiting for a reply.

1. **Open the demo.** Start a new conversation and select **International Tax Mode** under **Agent Presets**. You can close the wizard for now and reopen it at any time by clicking **Wizard** next to the message box.
2. **Review the preliminary findings.** Click **CRS Filing Assistant** and select **Please confirm all jurisdictions of tax residence and TINs**. The table shows which fields need verification. If you just want to explore the demo, you can stop here.
3. **Generate a checklist.** Make sure you’ve [selected an available model](#models) for this conversation, then click **Review and submit**. Set **Bank status** to **Sent only** and leave any fields you’re unsure about as **To be verified**. Click **Review submission**, then **Confirm submission and view results**.
4. **Ask follow-up questions.** Review the guidance for each field, the draft inquiry to the bank, and the official sources. Then send the three messages below in order.

| Send in the same conversation | What to expect |
| --- | --- |
| The bank says it received the documents and they’re awaiting review. | The status changes to “Documents received, pending review.” Your jurisdictions of tax residence and TINs stay the same. |
| Does getting a reply mean the process is complete? | The response explains the difference between receipt, review, and subsequent reporting. The record stays unchanged. |
| The bank withdrew its acknowledgment of receipt. | The status changes to “Acknowledgment of receipt withdrawn.” Click **View latest results again** to see the corrected checklist. |

**Submitting a checklist sends it only to the current conversation.** The workbench won’t send a letter to your bank, submit a filing to a tax authority, or issue a certificate of tax residence on your behalf. Start a new conversation for a different person or matter.

### Other questions to try

| Who it’s for | Sample question | What you get |
| --- | --- | --- |
| Cross-border workers, investors, and families | I’m on assignment in Singapore from Shenzhen, where my family still lives. Besides counting days, what should I check? | A summary of where you live and work, your family ties, and the homes available to you, plus a list of evidence to gather. |
| Corporate finance teams and teams expanding abroad | Our contract covers both technical services provided abroad and a software license. Which clauses should we check before paying? | Separate checks on the nature of the transaction, the scope of the rights granted, where the services are performed, and the payment arrangements. |
| Tax advisers, accountants, and wealth advisers | Prepare a workpaper for reviewing this payment. Use separate sections for known facts, supporting authorities, and conditions that could change the assessment. | A review of key assumptions and material for a client explanation or an internal handoff. |
| Exam candidates and educators | Give me a CPA practice question on tax treaties. Let me answer first, then explain any mistakes. | Targeted practice, mock exams, and a review of incorrect answers. |
| Researchers and policy analysts | Compare the permanent establishment articles in two treaties. Separate differences in wording from interpretations that still need verification. | A comparison framework covering sources, applicable periods, and points of contention. |

<a id="taxengine"></a>

## LoLR’s domain-specific engine architecture

Luoge Technology (Beijing) Co., Ltd. (罗格科技（北京）有限公司) developed LoLR’s domain-specific engine in-house. **LoLR TaxEngine** is its implementation for international tax. It brings together expert review methods, traceable source material, and rules that software can execute. When the conditions are clear, TaxEngine can assess a case and independently verify the calculations. When a task calls for contextual understanding, it gives the selected LLM the relevant domain knowledge, review steps, and facts of the case.

Suppose you ask, “What if I have a home in both places?” TaxEngine explains how that would affect the assessment and leaves the record unchanged. Only when you state “I have a home in both places” does it update that fact in a supported checklist.

### How the three components work together

| Component | Role | Availability |
| --- | --- | --- |
| **LoLR TaxLexis Harness** | Provides conversations, workspaces, forms, result cards, model selection, and local inference management. | This repository contains the client source code. See the [software license](#license) for permitted uses. |
| **LoLR TaxEngine** | Identifies the task, organizes the facts, draws on task-specific skills and knowledge bases, applies rules, performs calculations, and checks the results. | The core engine model is proprietary and distributed in a closed-source deployment package. |
| **LoLR TaxLexis** | An international tax LLM that interprets complex language, analyzes options, and explains results in plain language. | Model weights are obtained and licensed separately. You can also use another compatible model. |

### From question to result

TaxEngine stores **review procedures** in task-specific skills, keeps **policy documents and their sources** in a knowledge base, and uses local code to evaluate **explicit conditions and formulas**. You can update policy materials, revise review procedures, and switch LLMs independently.

This lets professional teams document the review steps, evidence requirements, and calculation rules for a common task, then check the results against similar cases. It reduces the need to retrain the base model.

| Stage | What TaxEngine checks | What you see |
| --- | --- | --- |
| **Understand the request** | Whose case is this? Which period and jurisdictions are involved? Do you need a conclusion or a workpaper? | Known facts and follow-up questions. |
| **Analyze the options** | Which issues need separate assessments? What conditions could change the outcome? | The steps behind the assessment, alternatives, and key assumptions. |
| **Verify the sources** | Does the material apply? Is it due for review? Where can you find the original text? | Official sources within the engine’s coverage, conditions for applying them, and items to verify. |
| **Apply the rules** | Do amounts, units, and currencies match up? Are all required inputs available? | Figures you can recalculate, the basis for the calculation, or a notice about missing inputs. |
| **Explain the result** | Is the answer for personal use, professional review, teaching, or research? | A concise answer, a checklist, a review workpaper, or a step-by-step explanation. |

### Two operating modes

- **Fast assessment and calculation.** When the facts are clear and the rules are supported, TaxEngine can run the checks on your CPU without calling an LLM for that turn. For example, try “I bought for USD 247 and sold for USD 316, with no fees. Just check the price difference.” You can verify the calculation yourself (`USD 316 − USD 247 = USD 69`). The result represents only the difference between the purchase and sale prices.
- **Hybrid reasoning.** With your permission, the selected model helps analyze and explain questions involving complex language, comparisons across jurisdictions, or multiple interpretations. TaxEngine supplies the review method, supporting facts, and checks it can run. If information is missing, it may ask follow-up questions or defer the assessment.

Selecting a model makes it available to assist. **Check the status in each response to see whether the model was used for that turn.** You can also type `上轮处理方式` (“How was the previous turn handled?”). Selecting **International Tax Mode** activates TaxEngine, so you don’t need to look for it in the LLM list.

### Beta coverage and performance

| Capability | Current focus | Limitations |
| --- | --- | --- |
| Tax residency checks | Common employment scenarios for foreign nationals in mainland China and Singapore, including days of residence and employment, domicile, family ties, and prerequisites for applying a tax treaty. | The dedicated forms cover only certain countries and taxpayer profiles. |
| CRS Filing Assistant | Self-certification for individual accounts at Hong Kong banks, including jurisdictions of tax residence, TINs, address changes, and bank replies. | The assistant checks each field and drafts correspondence. Refer to the bank’s own reply for the actual processing status. |
| Transactions and cross-border payments | The difference between the purchase and sale prices of a security, the choice of exchange rate, and contract terms for service fees and software licenses. | Rule-based recalculation requires supported inputs. Tax calculations, withholding, and payment approvals each require a separate check of the applicable conditions. |
| International tax advice | Treaty benefits, permanent establishments, withholding tax, foreign income and tax credits, transfer pricing, BEPS, Pillar Two, and related issues. | The engine can help organize questions and compare supporting authorities. Coverage varies by jurisdiction, year, and tax type. |
| Teaching and research | Practice questions for China’s CPA and CTA exams, the US EA exam, ACCA ATX-UK, and Hong Kong’s CTA exam, as well as policy comparisons. | Exercises are for teaching and practice. Consult the issuing bodies for official syllabi, exam schedules, and policy versions. |

**Correcting a fact in a simulated case.** In a tax residency record, entering “Change my days of residence in mainland China to 160” updates the previous value of 155. The number of days employed in Singapore remains 210. If you then enter 430 days by mistake, TaxEngine flags the correction as invalid and keeps the value at 160.

Two examples of local checks in Beta v0.8 document 16 turns. They show how to ask hypothetical questions, correct facts, handle invalid inputs, and revisit results. Both examples used fictional data and ran without calling an external LLM.

<a id="models"></a>

## Models and data

### Choose how to run the workbench

| Goal | Steps |
| --- | --- |
| Explore the examples | Open either demo in **International Tax Mode**, select sample conditions, and review the preliminary findings. You can do this without downloading a model. |
| Run an LLM locally | Go to **Settings → Local Inference Service**. Under **Hardware and Engine**, select a compatible llama.cpp build. Download or import a compatible GGUF file in **Model Marketplace**, load it in **My Models**, then return to the conversation and select it. |
| Use an existing model service | Add the provider and model under **Settings → Models**. Configure an API key or compatible endpoint as needed, then return to the conversation and select the model. |
| Set a default model for International Tax Mode | Open **Wizard → Model Assistance**, select a model, and choose whether to enable **Allow assistance from the selected model**. Select **Save default model** for future use or **Save and apply** to use it in the current conversation as well. |

The local model hub lets you search Hugging Face and ModelScope and pause or resume downloads. Once the model and inference engine are ready, you can run inference locally without an API key for a remote model. If your build doesn’t offer a LoLR TaxLexis download, import a compatible file you already have or select a model you’ve configured.

**How far can I get without configuring a model?** You can explore the interactive demos right away. Checklist submissions and follow-up questions go through the workbench conversation, which currently requires you to select an available model. Even with model assistance turned off, TaxEngine can run supported structured checks locally. If a question exceeds its local capabilities, it will prompt you to provide more information or configure model assistance.

### Control where your data goes

- In an International Tax Mode conversation, type `仅本机` (“Local only”) to restrict model assistance to your device for that conversation. Type `恢复自动` (“Resume automatic mode”) to let TaxEngine decide when to use a model again, subject to the permissions you set in the wizard.
- Remote model assistance may send your question, necessary context, a summary of the rules, or redacted material you’ve approved to the selected provider. When using **Ask a follow-up with this summary**, review the draft before sending it. Recheck your model assistance settings after switching models.
- You can use the workbench without a LoLR account. Downloading models, opening original policy documents, running remote inference, and using external tools may require internet access. Third-party services may require an account or API key. Never paste identity document numbers, TINs, bank account numbers, secret keys, or complete client files into a conversation or a public issue.

<a id="run"></a>
<a id="run-from-source"></a>

## Run from source

Install Git, Node.js (`^24.22.3 || >=26.13.1`), and pnpm (`11.28.5`). See [package.json](package.json) for the authoritative version requirements.

```sh
git clone https://github.com/LoLR-AI/LoLR-TaxLexis-Harness.git
cd LoLR-TaxLexis-Harness
pnpm install
pnpm run build
pnpm dsh web
```

By default, your browser opens [http://127.0.0.1:3080](http://127.0.0.1:3080). To open the page manually, start the workbench with `pnpm dsh web --no-open`. For more configuration options, see the [Web UI guide](docs/user/guide/index.md).

These commands start the workbench. To use the full set of international tax checks, proprietary skills, and demos, you’ll need the corresponding TaxEngine deployment package. Model weights are available separately. If you’re only modifying the client or developing general-purpose plugins, you can start with the workbench source code.

<details>
<summary>Development, desktop packaging, and environment variables</summary>

From the repository root, use the first command for web development with hot reload, the second for desktop development, or the third to run the built desktop app.

```sh
pnpm run dev:web
pnpm run dev:desktop
pnpm run start:desktop
```

For local development, choose the unsigned build command for your target platform. macOS builds require the Xcode Command Line Tools. Windows builds require a Windows x64 environment.

```sh
pnpm run package:desktop:mac:arm64:unsigned
pnpm run package:desktop:mac:x64:unsigned
pnpm run package:desktop:win:x64:unsigned
```

For signed and notarized builds, see the [desktop packaging configuration](apps/desktop/packaging/README.md#configuration-and-local-builds). The project manages platform support for native engine components and the availability of desktop installers separately.

The workbench stores its state in `~/.tax` by default. To use a different directory, set `DSH_HOME` in your system or shell environment before starting the workbench. Check the model hub for the local model download location. The launcher can read `.env` files from both the directory where you start it and the workbench state directory. See [.env.example](.env.example) for the format. Set the optional `MODELSCOPE_TOKEN` variable for authenticated access to ModelScope. Never commit a `.env` file containing credentials.

</details>

## Architecture and developer documentation

This project is derived from [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) and uses its [Cordis](https://github.com/cordiverse/cordis) plugin architecture. The workbench provides web and desktop apps, the `dsh` command-line interface (CLI), and a [Python SDK](python/sdk/README.md). The International Tax Mode preset connects the workbench to the engine. The graphical wizard and demo cards require the client UI. Configuration and plugin interfaces may undergo breaking changes during beta. Back up your local configuration and conversations before upgrading.

| Topic | Where to start |
| --- | --- |
| Web app, desktop app, and CLI | `apps/` · [Development guide](docs/development.md) |
| International Tax Mode and the local model hub | [How TaxEngine works](#taxengine) · [Workbench extensions](packages/tax/README.md) |
| General-purpose plugins, skills, and MCP | `packages/` · [Plugin development guide](docs/user/develop/basic/index.md) |
| How the application is assembled | `packages/bundle/` · [System architecture](docs/architecture.md) |
| Builds and releases | `scripts/` · [Desktop packaging](apps/desktop/packaging/README.md) |

The general-purpose workbench supports workspace files and terminal access, plans and to-do lists, collaboration between subagents, web search, browser automation, and Office document workflows. Available tools depend on the preset, plugins, and permissions. International Tax Mode restricts general-purpose tools. Features such as web search in a standard conversation don’t automatically carry over. Read the [safety notes](SAFETY.md) before running the workbench.

<a id="contributing"></a>

## Contributing

We welcome reproducible bug reports and suggestions through [GitHub Issues](https://github.com/LoLR-AI/LoLR-TaxLexis-Harness/issues). Include the client version, platform, preset, where the model runs (locally or remotely), a minimal example with sensitive data removed, and the expected and actual results. For issues with a tax rule, include the jurisdiction, year, and a link to the original official text.

- Before contributing code or documentation, read the [contributing guide](CONTRIBUTING.md) and [code of conduct](CODE_OF_CONDUCT.md). If you use a coding agent, see [AGENTS.md](AGENTS.md).
- Report security vulnerabilities privately through the [security reporting process](SECURITY.md). Keep sensitive details out of public issues.

<details>
<summary>Upstream project and academic citation</summary>

This project builds on DeepSeek Harness, developed by [DeepSeek AI](https://deepseek.com). For the architectural ideas behind it, see [A Programming Paradigm for Spatiotemporal Composability](https://arxiv.org/abs/2608.25512). If your research uses the upstream framework, you can cite it as follows.

```bibtex
@misc{deepseek-harness2026,
  title={DeepSeek Harness: Everything is a Plugin},
  author={DeepSeek-AI},
  year={2026},
  publisher={GitHub},
  howpublished={\url{https://github.com/deepseek-ai/deepseek-harness}},
}
```

</details>

<a id="license"></a>

## License and permitted uses

- **Client.** The [LoLR TaxLexis Harness Software License Agreement (Free Edition)](EULA.md) applies. See [LICENSE.md](LICENSE.md) for an overview. You may use the client free of charge for personal study, academic research, and teaching. Organizations may also evaluate it internally free of charge for up to 90 days. Commercial use requires a [written commercial license agreement](COMMERCIAL_LICENSE.md) signed in advance.
- **Domain-specific engine.** LoLR TaxEngine is distributed as a closed-source deployment package. Its use and distribution are subject to the license included in the package. The client source code excludes the engine’s core source code, proprietary skills, and original knowledge base materials.
- **Model weights.** LoLR TaxLexis is separately licensed under the LoLR Model License Agreement ([Chinese](MODEL_LICENSE.md) / [English](MODEL_LICENSE_EN.md)). For the license and provenance of the Qwen4-35B-A3B base model, see the [Apache License 2.0](LICENSE-APACHE-2.0.txt) and [NOTICE](NOTICE).
- **Upstream and third-party components.** Portions derived from DeepSeek Harness retain the MIT License. See [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for the original copyright and license notices and details of third-party dependencies.

Use the results only as a reference for study, research, and professional review. Before filing a return, making a payment, or making any other important decision, verify the facts of your case and consult the original official documents in force for the period in question. If needed, have a qualified professional review your case. See the [disclaimer](DISCLAIMER.md) for details.
