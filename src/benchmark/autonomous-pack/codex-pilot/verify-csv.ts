import { isAbsolute } from "node:path";
import { repository_task as locked } from "../../../../experiments/codex-lorelum-installation-pilot/pilot.json";
import { evaluateSemantic } from "../v2/evaluator";
import { inspectCodingTask } from "../v2/task";

// Trusted host only: neither the Agent nor its candidate container sees taskRoot.
const args = process.argv.slice(2);
if (args.length !== 3 || !args.every(isAbsolute)) {
  console.error("Usage: verify-csv <absolute frozen task root> <absolute candidate tree> <absolute new output directory>");
  process.exit(2);
}
const [taskRoot, workspace, outputDirectory] = args;
const task = await inspectCodingTask(taskRoot);
if (task.declaration.id !== locked.id || task.identities.input_sha256 !== locked.input_sha256 ||
    task.identities.evaluator_sha256 !== locked.verifier_sha256) {
  console.error("Task input or verifier does not match the pilot lock; export the task from the locked commit.");
  process.exit(2);
}
const result = await evaluateSemantic({
  workspace, outputDirectory,
  evaluatorRoot: task.evaluatorRoot,
  evaluatorSha256: locked.verifier_sha256,
  imageId: locked.verifier_image_id,
});
console.log(JSON.stringify(result));
process.exitCode = result.semantic === "pass" ? 0 : result.semantic === "fail" ? 1 : 2;
