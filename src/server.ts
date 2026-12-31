import { createServer } from "node:http";

const port = Number(process.env.PORT ?? 3000);

createServer((req, res) => {
  if (req.url === "/health") return res.end("ok");
  res.writeHead(404).end();
}).listen(port, () => console.log(`Dream House on port ${port}`));

process.on("SIGTERM", () => process.exit(0));
