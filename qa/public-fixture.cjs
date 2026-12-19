// Isolated, empty public catalogue. Never sign in or contact a live database.
require("node:http").createServer((req,res)=>{
  res.writeHead(200,{"Content-Type":"application/json","Content-Range":"*/0"});
  res.end("[]");
}).listen(54321,"127.0.0.1");
