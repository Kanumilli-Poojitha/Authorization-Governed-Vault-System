const { expect } = require('chai');
const { ethers } = require('ethers');
const { execSync } = require('child_process');

describe('Authorization-Governed Vault E2E', function () {
  this.timeout(30000);

  it('deploys, deposits, withdraws with valid auth, rejects replay', async function () {
    const rpc = process.env.RPC_URL || 'http://127.0.0.1:8545';
    const provider = new ethers.JsonRpcProvider(rpc);

    // compile
    execSync('npx hardhat compile', { stdio: 'inherit' });

    const accounts = await provider.listAccounts();
    expect(accounts.length).to.be.greaterThan(0);

    const deployerPk = process.env.DEPLOYER_PRIVATE_KEY;
    let deployerSigner;
    let validatorAddress;
    if (deployerPk) {
      deployerSigner = new ethers.Wallet(deployerPk, provider);
      validatorAddress = await deployerSigner.getAddress();
    } else {
      deployerSigner = provider.getSigner(accounts[0]);
      validatorAddress = accounts[0];
    }

    const fs = require('fs');
    const AuthArtifact = require('../artifacts/contracts/AuthorizationManager.sol/AuthorizationManager.json');
    const VaultArtifact = require('../artifacts/contracts/SecureVault.sol/SecureVault.json');

    let auth, vault;
    
    // Always deploy fresh for tests to ensure latest code
    const authFactory = new ethers.ContractFactory(AuthArtifact.abi, AuthArtifact.bytecode, deployerSigner);
    console.log('Deploying AuthorizationManager...');
    let currentNonce = await provider.getTransactionCount(validatorAddress, 'pending');
    const authDeployed = await authFactory.deploy(validatorAddress, { nonce: currentNonce });
    await authDeployed.deploymentTransaction()?.wait?.();
    currentNonce += 1;

    const vaultFactory = new ethers.ContractFactory(VaultArtifact.abi, VaultArtifact.bytecode, deployerSigner);
    console.log('Deploying SecureVault...');
    const vaultDeployed = await vaultFactory.deploy(authDeployed.target || authDeployed.address, { nonce: currentNonce });
    await vaultDeployed.deploymentTransaction()?.wait?.();
    currentNonce += 1;

    auth = authDeployed;
    vault = vaultDeployed;

    // deposit 1 ether
    const depositTx = await deployerSigner.sendTransaction({ to: vault.target || vault.address, value: ethers.parseEther('1.0'), nonce: currentNonce });
    await depositTx.wait?.();
    currentNonce += 1;
    console.log('Deposit successful, vault balance:', ethers.formatEther(await provider.getBalance(vault.target || vault.address)));

    const beforeRecipientBal = await provider.getBalance(accounts[1]);
    console.log('Recipient before:', accounts[1], 'balance:', ethers.formatEther(beforeRecipientBal));

    // build authorization
    let recipient = accounts[1];
    if (typeof recipient !== 'string') {
      if (recipient.address) recipient = recipient.address;
      else if (recipient.getAddress) recipient = await recipient.getAddress();
    }
    const amount = ethers.parseEther('0.4');
    const authId = ethers.randomBytes(32);
    const chainId = (await provider.getNetwork()).chainId;

    const packed = ethers.solidityPacked(['address','address','uint256','bytes32','uint256'], [vault.target || vault.address, recipient, amount, authId, chainId]);
    const digest = ethers.keccak256(packed);
    console.log('Message digest:', digest);

    // signer for validator - sign the digest with the Ethereum message prefix
    const validatorSigner = deployerPk ? new ethers.Wallet(deployerPk, provider) : deployerSigner;
    // signMessage adds the Ethereum signed message prefix automatically
    const signature = await validatorSigner.signMessage(ethers.getBytes(digest));
    console.log('Signature:', signature);
    console.log('Validator signer address:', await validatorSigner.getAddress());

    // perform withdrawal: any EOA can call; call via deployerSigner
    console.log('Performing withdrawal...');
    console.log('Vault address:', vault.target || vault.address);
    console.log('Recipient:', recipient);
    console.log('Amount:', ethers.formatEther(amount));
    
    const withdrawTx = await vault.connect(deployerSigner).withdraw(recipient, amount, authId, signature);
    console.log('Withdraw call returned, tx hash:', withdrawTx.hash);
    const receipt = await withdrawTx.wait?.();
    console.log('Receipt:', receipt);
    console.log('Withdrawal succeeded:', receipt?.hash || withdrawTx.hash);

    const afterRecipientBal = await provider.getBalance(recipient);
    console.log('Recipient after:', recipient, 'balance:', ethers.formatEther(afterRecipientBal));
    const received = afterRecipientBal - beforeRecipientBal;
    console.log('Received:', ethers.formatEther(received.toString()), 'Expected:', ethers.formatEther(amount));
    expect(received.toString()).to.equal(amount.toString());

    // replay should fail
    console.log('Attempting replay (should fail)...');
    try {
      await vault.connect(deployerSigner).withdraw(recipient, amount, authId, signature);
      throw new Error('expected replay to fail');
    } catch (err) {
      if (err.message === 'expected replay to fail') throw err;
      console.log('Replay correctly failed:', err.reason || err.message);
    }
  });
});
