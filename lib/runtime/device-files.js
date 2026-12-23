/* 一批改动只开一个写入通道。照片先于数据库，移除附件晚于数据库。
   每个批次在首次 await 前截取一致的快照，途中再发生的写入留给下一批。 */
export function createDeviceWrites({write, remove}) {
  const dirty = new Map();
  let running = null;
  function set(key, snapshot, database = false) {
    dirty.set(key, { snapshot, order: snapshot === null ? 2 : database ? 1 : 0 });
  }
  async function drain() {
    await Promise.resolve();
    try {
      while (dirty.size) {
        const batch = Array.from(dirty, ([key, entry]) => ({
          key, entry, bytes: entry.snapshot === null ? null : entry.snapshot(),
        })).sort((a, b) => a.entry.order - b.entry.order);
        for (const {key, entry, bytes} of batch) {
          if (bytes === null) await remove(key);
          else await write(key, bytes);
          if (dirty.get(key) === entry) dirty.delete(key);
        }
      }
    } finally {
      running = null;
    }
  }
  function flush() {
    if (!running && dirty.size) running = drain();
    return running || Promise.resolve();
  }
  return {set, flush};
}
