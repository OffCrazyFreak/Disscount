package pingai.user.admin;

import jakarta.validation.constraints.NotNull;

import pingai.user.AccountType;

record UpdateAccountTypeRequest(
        @NotNull(message = "{validation.accountType.required}")
        AccountType accountType) {
}
