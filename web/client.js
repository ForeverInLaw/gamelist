// Talks to client.wasm: a message goes in as JSON, a reply comes out. client/wasm.blood is the other side.
const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function loadModule() {
  return WebAssembly.compileStreaming(fetch("/assets/client.wasm"));
}

/** Starts a fresh client with no state. Returns `send(message) -> reply`. */
export function startClient(module) {
  const { exports: wasm } = new WebAssembly.Instance(module, {});
  wasm.__wasm_call_ctors();
  const session = wasm.gl_open();

  // The memory can grow during any call, so a view of it is only good until the next one.
  const view = (at, length) => new Uint8Array(wasm.memory.buffer, at, length);
  const allocate = (length) => wasm.blood_alloc(length, 16) >>> 0;

  return function send(message) {
    const input = encoder.encode(JSON.stringify(message));
    const inputAt = allocate(input.length);
    view(inputAt, input.length).set(input);
    const length = wasm.gl_send(session, inputAt, input.length) >>> 0;
    wasm.blood_free(inputAt, input.length);
    if (length === 0) throw new TypeError(`client.wasm does not know the event "${message.event.type}"`);

    const outputAt = allocate(length);
    wasm.gl_read(session, outputAt, length);
    const reply = JSON.parse(decoder.decode(view(outputAt, length)));
    wasm.blood_free(outputAt, length);
    return reply;
  };
}
