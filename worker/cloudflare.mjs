import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = new URL('../', import.meta.url);
const cwd = fileURLToPath(root);
const cli = fileURLToPath(new URL('node_modules/wrangler/bin/wrangler.js', root));
const deployment = new URL('wrangler.local.json', root);
const config = 'wrangler.json';
const remote = ['--config', 'wrangler.local.json'];

function wrangler(args, { capture = false, input } = {}) {
  const result = spawnSync(process.execPath, [cli, ...args], {
    cwd,
    encoding: 'utf8',
    input,
    stdio: [input ? 'pipe' : 'inherit', capture ? 'pipe' : 'inherit', 'inherit']
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Команда Cloudflare завершилась с ошибкой. Подробности выше.');
  return result.stdout;
}

function resource(list, create, match) {
  const find = () => JSON.parse(wrangler(list, { capture: true })).find(match);
  const existing = find();
  if (existing) return existing;
  wrangler(create);
  const created = find();
  if (!created) throw new Error('Cloudflare пока не показывает созданный ресурс. Повторите команду.');
  return created;
}

function resetPassword() {
  const password = randomBytes(24).toString('base64url');
  wrangler(['secret', 'put', 'ADMIN_PASSWORD', ...remote], { input: password });
  console.log('\nПароль для входа в /admin\n' + password + '\nСохраните его в менеджере паролей.');
}

function deploy() {
  const settings = JSON.parse(readFileSync(new URL(config, root), 'utf8'));
  const [database] = settings.d1_databases;
  const [media] = settings.kv_namespaces;
  const mediaName = settings.name + '-media';
  const lookup = ['--config', config];
  database.database_id = resource(
    ['d1', 'list', '--json', ...lookup],
    ['d1', 'create', database.database_name, '--update-config=false', ...lookup],
    row => row.name === database.database_name
  ).uuid;
  media.id = resource(
    ['kv', 'namespace', 'list', ...lookup],
    ['kv', 'namespace', 'create', mediaName, '--update-config=false', ...lookup],
    row => row.title === mediaName
  ).id;
  if (!database.database_id || !media.id) throw new Error('Не удалось получить идентификаторы базы и медиатеки.');
  writeFileSync(deployment, JSON.stringify(settings, null, 2) + '\n');
  wrangler(['d1', 'migrations', 'apply', 'DB', '--remote', '--force', ...remote]);
  wrangler(['deploy', '--keep-vars', ...remote]);
  const secrets = JSON.parse(wrangler(['secret', 'list', '--format', 'json', ...remote], { capture: true }));
  if (!secrets.some(secret => secret.name === 'ADMIN_PASSWORD')) resetPassword();
  console.log('\nПанель управления доступна по адресу сайта с окончанием /admin.');
}

try {
  const [mode, ...options] = process.argv.slice(2);
  if (mode === 'dev') {
    const localSecrets = existsSync(new URL('.dev.vars', root)) ? '.dev.vars' : '.dev.vars.example';
    wrangler(['d1', 'migrations', 'apply', 'DB', '--local', '--force', '--config', config]);
    wrangler(['dev', '--config', config, '--env-file', localSecrets, ...options, '--ip', '127.0.0.1']);
  } else if (mode === 'deploy') {
    deploy();
  } else if (mode === 'password') {
    if (!existsSync(deployment)) throw new Error('Сначала запустите npm run deploy.');
    resetPassword();
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
