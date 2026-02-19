// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";

/// @title AuthorizationManager
/// @notice Validates off-chain authorizations and enforces single-use consumption
contract AuthorizationManager {
    using ECDSA for bytes32;

    // signer allowed to issue authorizations
    address public immutable validator;
    uint256 public immutable networkId;

    // consumed authorizations keyed by keccak256(vault, authId)
    mapping(bytes32 => bool) public consumed;

    event AuthorizationConsumed(bytes32 indexed authKey, address indexed vault, address indexed recipient, uint256 amount, bytes32 authId);

    constructor(address _validator) {
        require(_validator != address(0), "invalid validator");
        validator = _validator;
        networkId = block.chainid;
    }

    /// @notice Verifies an off-chain authorization and marks it consumed. MUST be called by the vault contract specified in the authorization.
    /// @param vault The vault contract address the authorization is bound to. The caller must be this vault.
    /// @param recipient The recipient address authorized to receive funds
    /// @param amount The authorized withdrawal amount
    /// @param authId A unique authorization id chosen off-chain
    /// @param signature Signature over the deterministic authorization payload by `validator`
    function verifyAuthorization(
        address vault,
        address recipient,
        uint256 amount,
        bytes32 authId,
        bytes calldata signature
    ) external returns (bool) {
        require(msg.sender == vault, "caller-not-vault");

        // build deterministic message
        bytes32 message = keccak256(abi.encodePacked(vault, recipient, amount, authId, networkId));
        bytes32 digest = message.toEthSignedMessageHash();

        address signer = digest.recover(signature);
        require(signer == validator, "invalid-signature");

        bytes32 authKey = keccak256(abi.encodePacked(vault, authId));
        require(!consumed[authKey], "auth-consumed");

        // mark consumed before returning to prevent reuse via any future interleaving
        consumed[authKey] = true;

        emit AuthorizationConsumed(authKey, vault, recipient, amount, authId);
        return true;
    }
}
