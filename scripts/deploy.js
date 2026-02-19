const { execSync } = require('child_process');
const { ethers } = require('ethers');
const fs = require('fs');

async function main() {
  const rpc = process.env.RPC_URL || 'http://blockchain:8545';
  console.log('Using RPC:', rpc);

  // compile contracts
  try {
    console.log('Compiling contracts...');
    execSync('npx hardhat compile', { stdio: 'inherit' });
  } catch (err) {
    console.error('Compile failed', err);
    process.exit(1);
  }

  const provider = new ethers.JsonRpcProvider(rpc);

  // Prefer an explicit private key for deterministic deployments inside the deployer container.
  const pk = process.env.DEPLOYER_PRIVATE_KEY;
  let deployer;
  let validatorAddress;
  if (pk) {
    const wallet = new ethers.Wallet(pk, provider);
    deployer = wallet;
    validatorAddress = await wallet.getAddress();
  } else {
    const accounts = await provider.listAccounts();
    if (accounts.length === 0) {
      console.error('No accounts available from RPC');
      process.exit(1);
    }
    deployer = provider.getSigner(accounts[0]);
    validatorAddress = accounts[0];
  }

  console.log('Deployer / validator:', validatorAddress);

  // load artifacts from hardhat
  const artifactsPath = 'artifacts/contracts';
  if (!fs.existsSync(artifactsPath)) {
    console.error('Artifacts not found, compile may have failed');
    process.exit(1);
  }

  // Deploy AuthorizationManager
  const AuthorizationManager = require('../artifacts/contracts/AuthorizationManager.sol/AuthorizationManager.json');
  const AuthorizationFactory = new ethers.ContractFactory(AuthorizationManager.abi, AuthorizationManager.bytecode, deployer);
  console.log('Deploying AuthorizationManager...');
  let nonce = await provider.getTransactionCount(validatorAddress, 'pending');
  const auth = await AuthorizationFactory.deploy(validatorAddress, { nonce });
  nonce++;
  await auth.waitForDeployment?.();
  const authAddress = auth.target || auth.address;
  console.log('AuthorizationManager deployed at', authAddress);

  // Deploy SecureVault
  const VaultArtifact = require('../artifacts/contracts/SecureVault.sol/SecureVault.json');
  const VaultFactory = new ethers.ContractFactory(VaultArtifact.abi, VaultArtifact.bytecode, deployer);
  console.log('Deploying SecureVault...');
  const vault = await VaultFactory.deploy(authAddress, { nonce });
  nonce++;
  await vault.waitForDeployment?.();
  const vaultAddress = vault.target || vault.address;
  console.log('SecureVault deployed at', vaultAddress);

  const chainIdRaw = await provider.getNetwork().then(n => n.chainId);
  const chainId = typeof chainIdRaw === 'bigint' ? chainIdRaw.toString() : chainIdRaw;

  const out = {
    network: chainId,
    AuthorizationManager: authAddress,
    SecureVault: vaultAddress
  };

  console.log('Deployment result:', out);
  // write deployment info into the mounted workspace so host can read it
  fs.writeFileSync('./deploy-info.json', JSON.stringify(out, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
