// Create a self-signed code-signing identity in the login keychain, used by
// install:menubar to sign Ward.app instead of ad-hoc signing it.
//
// Why: on macOS 27, MenuBarAgent identifies an ad-hoc signed app's menu bar
// item by the app's name instead of its bundle identifier. Menu bar managers
// such as Ice 2 hide and show items by bundle identifier, so they can neither
// keep an ad-hoc signed Ward visible nor open it from their hidden bar.
//
// The identity never leaves this Mac: the key is generated here, imported into
// the login keychain (usable by codesign only) and the temporary files deleted.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const signingIdentity = "Ward Local Code Signing";

function run(command: string[], options: { quiet?: boolean } = {}) {
  const result = Bun.spawnSync(command, { stdout: "pipe", stderr: "pipe" });
  const output = new TextDecoder().decode(result.stdout) + new TextDecoder().decode(result.stderr);
  if (result.exitCode !== 0) throw new Error(`${command[0]} failed: ${options.quiet ? "" : output.trim()}`);
  return output;
}

/** Whether the login keychain already holds the identity (trusted or not). */
export function hasSigningIdentity() {
  const result = Bun.spawnSync(["/usr/bin/security", "find-identity", "-p", "codesigning"], { stdout: "pipe" });
  return new TextDecoder().decode(result.stdout).includes(`"${signingIdentity}"`);
}

if (import.meta.main) {
  if (hasSigningIdentity()) {
    console.log(`"${signingIdentity}" is already in your login keychain.`);
    process.exit(0);
  }
  const home = process.env.HOME;
  if (!home) throw new Error("macOS user environment is required.");
  const work = await mkdtemp(join(tmpdir(), "ward-signing-"));
  try {
    const key = join(work, "key.pem");
    const cert = join(work, "cert.pem");
    const bundle = join(work, "identity.p12");
    const password = crypto.randomUUID();
    run([
      "/usr/bin/openssl", "req", "-x509", "-newkey", "rsa:3072", "-sha256", "-days", "3650", "-nodes",
      "-keyout", key, "-out", cert, "-subj", `/CN=${signingIdentity}`,
      "-addext", "basicConstraints=critical,CA:false",
      "-addext", "keyUsage=critical,digitalSignature",
      "-addext", "extendedKeyUsage=critical,codeSigning",
    ]);
    run(["/usr/bin/openssl", "pkcs12", "-export", "-inkey", key, "-in", cert, "-name", signingIdentity, "-out", bundle, "-passout", `pass:${password}`], { quiet: true });
    // -T limits use of the private key to codesign, without a keychain prompt.
    run(["/usr/bin/security", "import", bundle, "-k", join(home, "Library", "Keychains", "login.keychain-db"), "-P", password, "-T", "/usr/bin/codesign"], { quiet: true });
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  console.log(`Created "${signingIdentity}" in your login keychain. Run bun run install:menubar to sign and install Ward.app.`);
}
