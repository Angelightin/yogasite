import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const files = [
  'content.generated.js', 'database.js', 'admin-auth.js',
  'studio-drafts.js', 'studio.js', 'runtime.js'
];
const adminTypes = {
  '.html': 'text/html', '.css': 'text/css', '.js': 'application/javascript'
};
const adminAssets = {};
for (const name of ['index.html', 'advanced.html', 'studio.css', 'studio-ui.js', 'editor.css', 'editor.js']) {
  const bytes = await readFile(new URL('admin/' + name, root));
  adminAssets['/admin/' + name] = [adminTypes[name.slice(name.lastIndexOf('.'))] + '; charset=utf-8', bytes.toString('base64')];
}
const modules = await Promise.all(files.map(name => readFile(new URL('worker/' + name, root), 'utf8')));
const sqlFolder = new URL('drizzle/', root);
const sqlFiles = (await readdir(sqlFolder)).filter(name => name.endsWith('.sql')).sort();
const migrations = await Promise.all(sqlFiles.map(async name => {
  const sql = await readFile(new URL(name, sqlFolder), 'utf8');
  const statements = sql.split(/^--> statement-breakpoint\s*$/m).map(statement => statement.trim()).filter(Boolean);
  return { name, statements };
}));
const out = new URL('dist/server/', root);
await mkdir(out, { recursive: true });
await writeFile(new URL('index.js', out),
  'const assets = ' + JSON.stringify(adminAssets) + ';\n' +
  'const databaseMigrations = ' + JSON.stringify(migrations) + ';\n' + modules.join('\n'));
