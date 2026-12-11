import { connect, JSONCodec } from "nats";

const jc = JSONCodec();
let nc = null;

export async function connectNats() {
    try {
        nc = await connect({ 
            servers: process.env.NATS_URL,
            waitOnFirstConnect: true,
            maxReconnectAttempts: -1
        })
        console.log("Connected to NATS");
    } catch(error) {
        console.log(`Connection failed: ${error.message}`);
    }
}

export function publishTodo(action, todo) {
    if (!nc) return;
    nc.publish("todos", jc.encode({ action, todo}))
}