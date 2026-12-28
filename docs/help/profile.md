---
description: Update your profile, manage contacts and login methods, and customize personal and group themes in Open Expense Splitter.
---

# Profile, contacts & appearance

## Profile menu and About

Open the user profile menu in the top navigation to find **Profile**, **Getting started guide**, **About**, and **Logout**. On a phone, open the main menu first.

**About** contains help, feature requests, the project website, source code, contact and donation links, Terms of Service, Privacy Policy, and license details. These links no longer appear in an app footer.

On the hosted app, **Logout** returns to the promotional website. When offline, it clears the local session and opens the sign-in page; reconnect before signing in again.

## Update your display name

Open **Profile**, edit your display name, and choose **Save profile**. This is the name other members see on expenses and balances.

![The profile page with display-name and appearance settings](/screenshots/profile.png)

## Profile pictures and member colors

Your Auth0 picture is imported on sign-in when your app profile has no picture.
A picture you have chosen in **Profile** is preserved. You can also upload a
picture or set its URL there.

Without a working picture, the app shows initials on a contrasting colored
avatar. Within a group, up to 12 members receive distinct fallback colors.
Larger groups reuse colors and add a member number; names and initials remain
available, so color is never the only identifier. Colors are consistent across
that group's views but may differ between groups or change when membership changes.

## Connect with people

Use the invitation controls on **Profile** to create a link, then share it yourself. Once the other person signs in and accepts, they become a known contact you can select when creating a group.

Invitations and contact changes require internet.

## Add login methods

Open **Profile > Login methods** to add a Gmail account, an email one-time code, or a passkey. This also lets someone who first signed in with Gmail add email-code and passkey login without creating a separate expense account.

First verify the account you are currently using in the Auth0 window. Then choose **Continue** to authenticate the method to add. For passkeys, choose **Create passkey** and finish Auth0's enrollment, or **Use existing passkey**. A password-only login does not complete passkey setup.

The original account and its expenses stay unchanged. Linking is refused if the other login already has a separate expense profile; existing expense accounts are not merged. Never create a second expense account before adding its login method here. The new login's email address must be verified.

These controls require internet and permission to open Auth0 popup windows.

## Choose a theme

Use the appearance controls to choose a theme. **System** follows your device's light or dark setting.

A group can have its own theme in **Group settings**. Turn on **Always use my theme, even in groups** in your profile if you prefer one appearance everywhere.

![The appearance picker offering light, dark, and other themes](/screenshots/themes.png)

The **Custom** option is for people who already have a compatible DaisyUI theme. You do not need it for everyday use; the built-in choices are ready to use.

Paste the full export from the [DaisyUI theme generator](https://daisyui.com/theme-generator/), including its `@plugin "daisyui/theme"` wrapper. The editor cleans and validates it before saving. Built-in themes save and preview immediately; custom CSS uses **Apply and save custom theme**.

Group owners choose a theme in **Group settings**. **Follow personal theme** leaves each member's preference unchanged. Theme preferences also sync after offline changes.
