// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

interface IAuthorizationManager {
    function verifyAuthorization(address vault, address recipient, uint256 amount, bytes32 authId, bytes calldata signature) external returns (bool);
}

/// @title SecureVault
/// @notice Holds native funds and executes withdrawals only after AuthorizationManager approval
contract SecureVault is ReentrancyGuard {
    IAuthorizationManager public immutable authManager;

    // internal accounting of deposited native currency
    uint256 public accountingBalance;

    event Deposit(address indexed sender, uint256 amount);
    event Withdrawal(address indexed recipient, uint256 amount, bytes32 indexed authId);

    constructor(address _authManager) {
        require(_authManager != address(0), "invalid-auth-manager");
        authManager = IAuthorizationManager(_authManager);
    }

    receive() external payable {
        require(msg.value > 0, "zero-deposit");
        accountingBalance += msg.value;
        emit Deposit(msg.sender, msg.value);
    }

    /// @notice Withdraw `amount` to `recipient` if `authManager` verifies the provided authorization. State updated before transfer.
    /// @param recipient The destination address
    /// @param amount The amount to withdraw (in wei)
    /// @param authId The unique authorization id bound off-chain
    /// @param signature Signature provided by the off-chain validator
    function withdraw(address payable recipient, uint256 amount, bytes32 authId, bytes calldata signature) external nonReentrant {
        require(amount > 0, "zero-amount");
        require(recipient != address(0), "invalid-recipient");

        // 1) ask auth manager to validate and mark consumed. It requires msg.sender==address(this) so this contract is the caller.
        bool ok = authManager.verifyAuthorization(address(this), recipient, amount, authId, signature);
        require(ok, "auth-failed");

        // 2) check balance and update internal accounting BEFORE transfer
        require(accountingBalance >= amount, "insufficient-balance");
        accountingBalance -= amount;

        // 3) transfer value using call, revert deterministically on failure
        (bool sent, ) = recipient.call{value: amount}("");
        require(sent, "transfer-failed");

        emit Withdrawal(recipient, amount, authId);
    }
}
