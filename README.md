# Secure Locker - Advance Encryption & Secure Shredder

A professional-grade Electron application designed for secure folder locking, file shredding, and encrypted secret management. Built with a focus on "Plausible Deniability" and irreversible data destruction.

## 🚀 Key Features

- **AES-256 Folder Locking**: Military-grade encryption for your sensitive directories.
- **Plausible Deniability (Decoy Mode)**: Unlock a hidden "decoy" version of your vault to mislead observers.
- **Secure File Shredder**: Multi-pass secure overwrite ensures shredded data is unrecoverable.
- **Encrypted Secret Manager**: store logins, addresses, and private notes in a secure JSON-backed vault.
- **Super Nuclear Wipe**: An emergency panic button that shreds all user data, tracked vaults, and app logs instantly.
- **Auto-Lock Security**: Automatic application termination after 5 minutes of inactivity.
- **Custom Aesthetics**: Multiple premium themes including Nordic Ice, Cyberpunk Gold, and Midnight Purple.

## 🛠️ Technical Stack

- **Framework**: Electron (Main & Renderer process)
- **Encryption**: AES-256-CBC with unique IV and per-session salts.
- **Shredding**: multi-pass overwrite (3, 7, or 35 passes).
- **Persistence**: JSON-based profiles and configurations.

## 📦 Installation & Setup

1. **Clone the repository**:
   ```bash
   git clone https://github.com/csanders01914/file_locker
   cd "File Locker"
   ```

2. **Install dependencies**:
   ```bash
   npm install
   ```

3. **Start the application**:
   ```bash
   npm start
   ```

## 🛡️ Security Best Practices

- **Master Password**: Choose a password that is at least 12 characters long with a mix of symbols and cases. This password cannot be recovered.
- **Decoy Strategy**: Always maintain a "decoy" subfolder with non-sensitive items to ensure plausible deniability is convincing.
- **Direct Shredding**: Use high-intensity (7+ passes) for highly sensitive medical or financial documents.

## 📄 Documentation

A full User Guide is available within the application under the **"Help & Docs"** tab.

## � Support

For technical support or inquiries, please email: [Support@Tools-Library.com](mailto:Support@Tools-Library.com)

## �📜 License

Private Property. All rights reserved.
