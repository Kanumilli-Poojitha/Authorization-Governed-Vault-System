# Authorization-Governed Vault System

This repository implements a two-contract system:

- `AuthorizationManager.sol` — validates off-chain authorizations and enforces one-time usage.
- `SecureVault.sol` — holds native funds and only performs withdrawals after the authorization manager confirms an authorization.

Quick start

1. Start the system:

```sh
docker-compose up --build
```

2. The `deployer` container will compile and deploy both contracts to the local Ganache RPC at `http://localhost:8545` and print deployed addresses.

Authorization design

- Off-chain authorizations are deterministic messages hashed as `keccak256(abi.encodePacked(vault, recipient, amount, authId, chainId))`.
- The authorized validator signs the 32-byte hash using the standard Ethereum personal message signing scheme (the same digest used by OpenZeppelin `toEthSignedMessageHash`).
- The vault calls `AuthorizationManager.verifyAuthorization(...)` with the same parameters and the signature; the manager recovers the signer, checks it equals the configured validator, ensures the `authId` hasn't been consumed for that vault, marks it consumed, and returns success.

Replay protection

- The authorization manager keys consumed authorizations by `keccak256(vault, authId)`. Each `authId` is bound to a specific vault (and signature includes `vault` and `chainId`) so it cannot be replayed across vaults or networks.
- The manager marks consumption before returning to avoid races.

Off-chain signing example (Node + ethers v6)

```js
import { ethers } from 'ethers';

function buildDigest(vault, recipient, amount, authId, chainId) {
  const packed = ethers.solidityPacked(['address','address','uint256','bytes32','uint256'], [vault, recipient, amount, authId, chainId]);
  return ethers.keccak256(packed);
}

// Example usage:
// const digest = buildDigest(vaultAddress, recipientAddress, amountWei, authIdHex32, chainId);
// const signature = await signer.signMessage(ethers.getBytes(digest));
```

Notes

- The vault performs all critical state updates (reducing `accountingBalance`) before transferring funds and uses the authorization manager for verification.
- `AuthorizationManager.verifyAuthorization` requires the caller to be the vault address in the signed payload — this ensures only the intended vault can consume an authorization.

Files of interest

- `contracts/AuthorizationManager.sol`
- `contracts/SecureVault.sol`
- `scripts/deploy.js`
- `docker/Dockerfile` and `docker/entrypoint.sh`
- `docker-compose.yml`
