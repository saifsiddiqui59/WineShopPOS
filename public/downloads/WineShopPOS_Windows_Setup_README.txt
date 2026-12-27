WineShopPOS Windows customer package
====================================

Customer path:
Top-right user menu -> Account -> About -> Install WineShopPOS on Windows

Package:
WineShopPOS_Customer_Windows_Setup.zip

Contains:
- WineShopPOS_Windows_App_Setup.cmd
- WineShopPOS_Windows_App_Remove.cmd
- README.txt

The package always opens:
https://wineshoppos.z29.web.core.windows.net/

The first opening asks the app to set up the shop's own free AI account
(?setup=ai). Only app versions with Luna do this step. Luna is on DEV only now.

Build: bash scripts/build-windows-package.sh public/downloads/WineShopPOS_Customer_Windows_Setup.zip
The DEV release makes its own package, "WineShopPOS DEV", which opens the DEV site.

No Supabase keys, Azure keys, passwords, Git credentials or .env files are included.
