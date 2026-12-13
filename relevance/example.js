/**
 * Runnable usage of filterRelevant, then generateDiff / smartapply.
 *
 *   node relevance/example.js --check
 *   node relevance/example.js --list
 *   node relevance/example.js --project shelf --task paginate-books --dry-run
 *   PATCHLING_LLM_API_KEY=sk-nano-... node relevance/example.js --project shelf --task paginate-books
 *   node relevance/example.js --project shelf --task paginate-books --apply --out /tmp/shelf-filter.json
 *
 * --check and --dry-run do not call a model. A live run asks the cheap model
 * about each file, then (with --apply) uses the kept files for generateDiff
 * and smartapply in memory. Unclear answers keep the file.
 */

import { accessSync, constants, lstatSync, realpathSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve, sep } from "node:path";
import { parseArgs } from "node:util";
import { filterRelevant, buildPrompt, postChat, CHEAP_MODEL } from "./filterRelevant.js";
import { CORPUS_PATH, loadCorpus, loadProject, REPO_ROOT, validateCorpus } from "./benchmark.js";

function reportPath(name) {
  const file = resolve(name);
  const projects = resolve(REPO_ROOT, "relevance/projects");
  let target, info;
  try {
    target = resolve(realpathSync(dirname(file)), basename(file));
    info = lstatSync(target, { throwIfNoEntry: false });
    if (info?.isSymbolicLink() || info?.nlink > 1 || (info && !info.isFile()))
      throw new Error();
    accessSync(info ? target : dirname(target), constants.W_OK);
  } catch {
    throw new Error("Choose a writable --out file in an existing directory. Links are not supported.");
  }
  if (target === CORPUS_PATH || target === projects || target.startsWith(projects + sep))
    throw new Error("Choose an --out file outside the sample projects and separate from corpus.json.");
  return target;
}

function options() {
  const flag = { type: "boolean" }, text = { type: "string" };
  const { values } = parseArgs({ options: {
    help: { ...flag, short: "h" }, check: flag, list: flag, "dry-run": flag, apply: flag,
    project: text, task: text, model: text, "diff-model": text, out: text,
  } });
  if ((values.check || values.list) && Object.keys(values).length > 1)
    throw new Error("Use --check or --list alone. To preview a task, use --project ID --task ID --dry-run.");
  if (values["dry-run"] && (values.apply || values.out != null))
    throw new Error("--dry-run only prints a prompt. Remove --apply and --out.");
  for (const [name, value] of Object.entries(values)) {
    if (typeof value === "string" && !value.trim()) throw new Error(`--${name} needs a value.`);
  }
  if (values.out) values.out = reportPath(values.out);
  return values;
}

function printHelp() {
  console.log(`Usage: node relevance/example.js [--check | --list | --project ID --task ID]

Options:
  --check            validate the hand-labeled corpus and exit
  --list             list projects and tasks
  --project ID       sample project (shelf, ink, pantry)
  --task ID          task id inside that project
  --dry-run          print the yes/no prompt for the first file and exit
  --apply            generateDiff + smartapply in memory on kept files (additional charges possible)
  --model ID         cheap filter model (default ${CHEAP_MODEL})
                     prompt v4, 1024 output tokens, Hy4 Flash effort none
  --diff-model ID    model for generateDiff / smartapply
  --out FILE         write { project, task, decisions } JSON a benchmark can score
  --help             show this help
`);
}

function listTasks(corpus) {
  for (const project of corpus.projects) {
    console.log(`${project.id}  ${project.name}`);
    for (const task of project.tasks) {
      console.log(`  ${task.id}${task.filterOnly ? " (filter only)" : ""}`);
      console.log(`    relevant: ${task.relevant.join(", ")}`);
    }
  }
}

async function liveFilter(files, task, model) {
  let patchling;
  try {
    patchling = await import("patchling");
  } catch {
    console.error("error: npm install patchling  (needed for a live filter; --check and --dry-run do not need it)");
    process.exit(1);
  }
  const apiKey = patchling.resolveApiKey(process.env.PATCHLING_LLM_API_KEY);
  if (!apiKey?.trim()) {
    console.error("error: set PATCHLING_LLM_API_KEY, or pass --dry-run to preview the prompt");
    process.exit(2);
  }
  const baseUrl = patchling.resolveBaseUrl(process.env.PATCHLING_LLM_BASE_URL);
  const controller = new AbortController();
  const { signal } = controller;
  const result = await filterRelevant(files, task, {
    model, signal,
    async callLlm(req) {
      try {
        return await postChat(req, { apiKey, baseUrl, signal });
      } catch (error) {
        if ([401, 402, 403].includes(error.status)) {
          const action = error.status === 402 ? "Check your balance." : "Check PATCHLING_LLM_API_KEY.";
          controller.abort(new Error(`Filter stopped (HTTP ${error.status}). ${action}`));
        }
        throw error;
      }
    },
    onDecision: (decision) => {
      const mark = decision.uncertain ? "keep?" : decision.relevant ? "yes" : "no";
      console.log(`${mark.padEnd(6)} ${decision.path}`);
    },
  });
  return { patchling, apiKey, baseUrl, ...result };
}

async function applyDiff(patchling, task, relevant, diffModel, apiKey, baseUrl) {
  const kept = Object.keys(relevant);
  if (!kept.length) {
    console.log("filter kept nothing; skipping generateDiff");
    return;
  }
  console.log(`\ngenerateDiff on ${kept.length} file(s): ${kept.join(", ")}`);
  const diff = await patchling.generateDiff(patchling.buildEnvironment(relevant), task, {
    apiKey,
    baseUrl,
    model: diffModel,
  });
  console.log(diff || "(empty diff)");
  console.log("\nsmartapply on the same kept map");
  const updated = await patchling.smartapply(diff, relevant, { apiKey, baseUrl, model: diffModel });
  const changed = [];
  for (const path of new Set([...Object.keys(relevant), ...Object.keys(updated)])) {
    if (updated[path] !== relevant[path]) changed.push(path);
  }
  console.log(changed.length ? `changed: ${changed.join(", ")}` : "smartapply produced no change");
}

async function main() {
  const args = options();
  if (args.help) {
    printHelp();
    return;
  }
  const corpus = loadCorpus();
  if (args.check) {
    const errors = validateCorpus(corpus);
    if (errors.length) {
      for (const error of errors) console.error(`error: ${error}`);
      process.exit(1);
    }
    console.log(`corpus ok (${corpus.projects.length} projects)`);
    return;
  }
  if (args.list) {
    listTasks(corpus);
    return;
  }

  const { project: projectId, task: taskId } = args;
  if (!projectId || !taskId) {
    printHelp();
    process.exit(1);
  }
  const errors = validateCorpus(corpus);
  if (errors.length) {
    for (const error of errors) console.error(`error: ${error}`);
    process.exit(1);
  }
  const { project, files } = loadProject(projectId, corpus);
  const task = project.tasks.find((item) => item.id === taskId);
  if (!task) {
    console.error(`error: ${projectId} has no task ${taskId}`);
    process.exit(1);
  }

  if (task.filterOnly && args.apply) throw new Error(task.filterOnly + " Remove --apply to score this task.");
  const model = args.model || CHEAP_MODEL;
  const paths = Object.keys(files);
  console.log(`${project.name} / ${task.id}`);
  if (task.filterOnly) console.log(task.filterOnly);
  console.log(`${paths.length} files. Hand-labeled relevant: ${task.relevant.join(", ")}`);

  if (args["dry-run"]) {
    const [first] = paths;
    console.log(`\n--- prompt for ${first} ---\n`);
    console.log(buildPrompt(first, files[first], task.task, { model }));
    console.log(`\n(dry run: ${paths.length} prompts would be sent, one per file)`);
    return;
  }

  const diffModel = args["diff-model"] || model;
  const { patchling, apiKey, baseUrl, relevant, decisions, failedOpen } = await liveFilter(files, task.task, model);
  const kept = Object.keys(relevant);
  console.log(`\nkept ${kept.length} / ${paths.length}`);

  if (failedOpen) console.warn(`Kept ${failedOpen} uncertain file(s). Review each "keep?" decision.`);
  const outPath = args.out;
  if (outPath) {
    const payload = { project: project.id, task: task.id, decisions };
    writeFileSync(reportPath(outPath), JSON.stringify(payload, null, 2) + "\n");
    console.log(`wrote ${outPath}`);
  }

  if (failedOpen === paths.length) throw new Error("All answers were uncertain. Check the endpoint and filter model before generating a diff.");
  if (args.apply) {
    await applyDiff(patchling, task.task, relevant, diffModel, apiKey, baseUrl);
  }
}

main().catch((err) => {
  console.error("error:", err.message || String(err));
  process.exit(1);
});
