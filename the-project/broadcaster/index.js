import { connect, JSONCodec } from "nats";

const jc = JSONCodec();

function formatMessage({ action, todo }) {
    if (action === "created") {
        return `Todo created: ${todo.text}`
    }else if (action === "updated") {
        return `Todo updated: ${todo.text}, done: ${todo.done}`;
    }
}

async function sendToDiscord(text) {
    const response = await fetch(process.env.DISCORD_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username: "bot", content: text}),
    });

    if(!response.ok) {
        console.log(`Discord responded ${response.status}: ${await response.text()}`);
    }else {
        console.log(`Sent to Discord: ${text}`);
    }
}

const nc = await connect({
    servers: process.env.NATS_URL,
    waitOnFirstConnect: true,
    maxReconnectAttempts: -1,
})
console.log("Connected to NATS");

const sub = nc.subscribe("todos", { queue: "broadcaster" });

process.on("SIGTERM", async() => {
  console.log("Shutting down");
  await nc.drain();
});

for await (const msg of sub) {
    try {
        const data = jc.decode(msg.data);
        const message = formatMessage(data);
        if(!message) {
            console.log(`Ignored message: ${JSON.stringify(data)}`);
            continue;
        }
        await sendToDiscord(message);
    } catch (e) {
        console.log(`Failed to handle message: ${e.message}`)
    }
}
