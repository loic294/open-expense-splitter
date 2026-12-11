exports.onExecutePostLogin = async (event, api) => {
  api.idToken.setCustomClaim(
    "https://open-expense-splitter.loicba.me/passkey-authenticated",
    event.authentication?.methods?.some((method) => method.name === "passkey") === true,
  );
};
