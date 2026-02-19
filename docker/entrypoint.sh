#!/bin/sh
set -e

echo "Waiting for blockchain RPC at ${RPC_URL:-http://blockchain:8545}..."
node -e "const http=require('http');const url=process.env.RPC_URL||'http://blockchain:8545';(async function(){for(;;){try{await new Promise((res,rej)=>{const req=http.get(url,(r)=>{res();req.destroy();});req.on('error',rej);});break;}catch(e){console.log('RPC not ready, retrying...');await new Promise(r=>setTimeout(r,1000));}}})()"

echo "Installing npm dependencies..."
npm install --production=false

if [ "${RUN_TESTS:-0}" = "1" ]; then
  echo "Running tests..."
  npm test
else
  echo "Running deployment script..."
  node scripts/deploy.js
  echo "Deployment finished. Sleeping to keep container alive for inspection." 
  tail -f /dev/null
fi
