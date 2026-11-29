// Builds an MCP Bundle (.mcpb) for desktop hosts such as Claude Desktop.
// The bundle contents come from `npm pack`, so it ships exactly the files the
// npm release ships (no local settings, tokens or development files), plus
// production dependencies, the manifest and an icon.
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const MCPB_CLI = '@anthropic-ai/mcpb@2.1.2';
const root = fileURLToPath(new URL('..', import.meta.url));
const buildDirectory = join(root, 'build', 'mcpb');
const stage = join(buildDirectory, 'stage');
const isWindows = process.platform === 'win32';

function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: ['ignore', 'pipe', 'inherit'], encoding: 'utf8', shell: isWindows });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(' ')} failed with status ${result.status}`);
  return result.stdout;
}

const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
rmSync(buildDirectory, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });

// `npm pack` runs `prepack` (a clean build) and applies the `files` allowlist.
const [packed] = JSON.parse(run('npm', ['pack', '--json', '--pack-destination', buildDirectory]));
run('tar', ['-xzf', join(buildDirectory, packed.filename), '-C', stage, '--strip-components=1']);
copyFileSync(join(root, 'package-lock.json'), join(stage, 'package-lock.json'));
run('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], stage);
rmSync(join(stage, 'package-lock.json'));
copyFileSync(join(root, 'assets/brand/bmd-final/png/black/bmd-logo-256.png'), join(stage, 'icon.png'));

const { toolCatalog } = await import(pathToFileURL(join(stage, 'dist/tools/catalog.js')).href);
const manifest = {
  manifest_version: '0.3',
  name: 'bookmarkdown-mcp-server',
  display_name: 'BookMarkdown',
  version: pkg.version,
  description: 'Let your AI assistant read and organize your browser tabs and BookMarkdown library through the BMD Chrome extension.',
  long_description: [
    'Runs the BookMarkdown MCP server locally. The BMD Chrome extension connects to it over a loopback WebSocket; nothing is sent to a cloud service.',
    '',
    'After installing, open the local settings page (http://127.0.0.1:38472/ by default) and use one-click pairing to connect the extension.',
    'Only one BookMarkdown server can run per machine: stop any separately started `bookmarkdown-mcp-server daemon` first.',
  ].join('\n'),
  author: { name: 'BookMarkdown', url: pkg.homepage },
  repository: { type: 'git', url: pkg.repository.url.replace(/^git\+/, '') },
  homepage: pkg.homepage,
  support: pkg.bugs.url,
  license: pkg.license,
  icon: 'icon.png',
  keywords: pkg.keywords,
  server: {
    type: 'node',
    entry_point: 'dist/cli.js',
    mcp_config: { command: 'node', args: ['${__dirname}/dist/cli.js', 'stdio'], env: {} },
  },
  tools: Object.values(toolCatalog).map(({ name, description }) => ({ name, description })),
  compatibility: {
    platforms: ['darwin', 'win32', 'linux'],
    runtimes: { node: pkg.engines.node },
  },
};
writeFileSync(join(stage, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);

const output = join(buildDirectory, `bookmarkdown-mcp-server-${pkg.version}.mcpb`);
run('npx', ['-y', MCPB_CLI, 'validate', join(stage, 'manifest.json')]);
run('npx', ['-y', MCPB_CLI, 'pack', stage, output]);
console.log(output);
