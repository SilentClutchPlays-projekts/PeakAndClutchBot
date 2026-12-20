function parseCorner(value) {
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 3 || parts.some((part) => !/^-?\d+$/.test(part))) {
    throw new Error('Each farm-area corner must contain exactly three whole numbers: X Y Z.');
  }
  const [x, y, z] = parts.map(Number);
  return { x, y, z };
}

export function parseCommand(input) {
  const line = String(input ?? '').trim();
  if (!line) return { type: 'empty' };
  if (!line.startsWith('/')) return { type: 'chat', message: line };

  const firstSpace = line.indexOf(' ');
  const command = (firstSpace === -1 ? line : line.slice(0, firstSpace)).toLowerCase();
  const args = firstSpace === -1 ? '' : line.slice(firstSpace + 1).trim();

  if (command === '/help') return { type: 'help' };
  if (command === '/status') return { type: 'status' };
  if (command === '/quit' || command === '/exit') return { type: 'quit' };
  if (command !== '/farm') return { type: 'unknown', command };

  if (args.toLowerCase() === 'stop') return { type: 'farm-stop' };

  const match = args.match(/^([a-z0-9_]+)(?:\s+([\s\S]+))?$/i);
  if (!match) throw new Error('Usage: /farm <crop> [yes] or /farm <crop> X Y Z|X Y Z [yes].');

  const crop = match[1].toLowerCase();
  let tail = (match[2] ?? '').trim();
  let autoStore = false;

  if (tail.toLowerCase() === 'yes') {
    autoStore = true;
    tail = '';
  } else if (/\s+yes$/i.test(tail)) {
    autoStore = true;
    tail = tail.replace(/\s+yes$/i, '').trim();
  }

  let corners = null;
  if (tail) {
    const pair = tail.split('|');
    if (pair.length !== 2) {
      throw new Error('Use a vertical bar between the two corners: /farm wheat 100 64 200|110 64 210.');
    }
    corners = [parseCorner(pair[0]), parseCorner(pair[1])];
  }

  return { type: 'farm-start', crop, autoStore, corners };
}
