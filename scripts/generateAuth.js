const { ethers } = require('ethers');

async function main() {
  const rpc = process.env.RPC_URL || 'http://blockchain:8545';
  const provider = new ethers.JsonRpcProvider(rpc);
  const accounts = await provider.listAccounts();
  if (accounts.length === 0) throw new Error('no accounts');

  const signer = provider.getSigner(accounts[0]);

  const argv = require('minimist')(process.argv.slice(2));
  const vault = argv.vault || argv.v;
  const recipient = argv.recipient || argv.r || accounts[1];
  const amount = argv.amount || argv.a || '0';
  const authId = argv.authId || argv.id || '0x' + '01'.padStart(64, '0');

  if (!vault) {
    console.error('usage: node scripts/generateAuth.js --vault <vaultAddress> --recipient <recipient> --amount <wei> --authId <32-byte-hex>');
    process.exit(1);
  }

  const chainId = await provider.getNetwork().then(n => n.chainId);

  const abiTypes = ['address','address','uint256','bytes32','uint256'];
  const packed = ethers.solidityPacked(abiTypes, [vault, recipient, amount, authId, chainId]);
  const digest = ethers.keccak256(packed);

  const signature = await signer.signMessage(ethers.getBytes(digest));

  console.log(JSON.stringify({ vault, recipient, amount, authId, chainId, digest, signature }, null, 2));
}

main().catch(err => { console.error(err); process.exit(1); });
