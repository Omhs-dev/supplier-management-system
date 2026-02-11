# Schwarz Supplier Management System

A secure, automated system for managing Supplier data confirmations between Admins and Suppliers. Built with **SAP Cloud Application Programming Model (CAP)** and **React**.

## 🚀 Overview

This application streamlines the process of requesting and collecting data documents from suppliers. It consists of three main components:

1.  **Backend (CAP/Node.js)**: Handles business logic, email notifications, security (rate limiting, access codes), and database operations.
2.  **Admin Portal (React)**: Allows internal staff to manage suppliers, send invites, and track submission statuses.
3.  **Supplier Portal (React)**: A secure, external-facing interface for suppliers to upload their confirmation documents.

## ✨ Features

### 🛡️ Security
*   **Secure Access**: Suppliers access the portal via a unique, time-sensitive link and a separate 6-character access code sent via email.
*   **Abuse Prevention**: Implements rate limiting and failure blocking by IP to prevent brute-force attacks.
*   **Link Expiry**: Access links expire after 3 visits or upon successful submission.
*   **Data Validation**: Strict input validation for emails, content types (PDF only), and file sizes.

### 👤 Admin Portal
*   **Supplier Management**: Add and manage supplier contact lists.
*   **One-Click Invites**: Send secure upload invitations via email (triggered via Gmail SMTP).
*   **Live Tracking**: Real-time status updates:
    *   🔵 **SENT**: Invite sent, waiting for supplier.
    *   🟢 **SUBMITTED**: Supplier has successfully uploaded the file.
    *   🔴 **EXPIRED**: Status updates if the link is clicked too many times without submission.
*   **File Review**: Preview and download submitted PDF documents directly.

### 🏢 Supplier Portal
*   **Simple Workflow**: Simplified 2-step verification (Link + Code).
*   **Upload**: Drag-and-drop interface for uploading confirmation documents (PDF).
*   **Feedback**: Instant confirmation upon successful submission.

## 🛠️ Tech Stack

*   **Backend Framework**: SAP CAP (Node.js)
*   **Database**: SQLite (Development) / SAP HANA (Production ready)
*   **Frontend**: React, Vite, Ant Design
*   **Email Service**: Nodemailer (Gmail SMTP)
*   **Environment**: Node.js v18+

## 📂 Project Structure

```
├── app/
│   ├── admin-portal/      # React Admin App (Vite)
│   └── supplier-portal/     # React Supplier App (Vite)
├── backend/               # Main Backend Logic
│   ├── db/                # Database Schemas (CDS)
│   ├── srv/               # Service Definitions & Handlers
│   └── .env               # Environment Variables (Not committed)
├── package.json           # Root Project Config
└── mta.yaml               # Multi-Target Application Config (Deployment)
```

## ⚙️ Setup & Installation

### Prerequisites

*   Node.js (LTS version recommended)
*   [@sap/cds-dk](https://cap.cloud.sap/docs/get-started/) installed globally (`npm i -g @sap/cds-dk`)

### 1. Install Dependencies

**Backend:**
```bash
npm install
```

**Frontends:**
```bash
cd app/admin-portal && npm install
cd ../supplier-portal && npm install
```

### 2. Configure Environment

Create a `.env` file in the `backend/` directory:

```env
GMAIL_USER=your-email@gmail.com
GMAIL_PASS=your-app-password
TEST_EMAIL=test-recipient@example.com
```

> **Note:** For Gmail, you must generate an "App Password" in your Google Account security settings.

## 🚀 Running the Project

1.  **Start the Backend**
    In the root directory:
    ```bash
    cd backend
    cds watch
    ```
    The server typically runs on `http://localhost:4004`

2.  **Start the Admin Portal**
    In a new terminal:
    ```bash
    cd app/admin-portal
    npm run dev
    ```
    Access at `http://localhost:5173`

3.  **Start the Supplier Portal**
    In a new terminal:
    ```bash
    cd app/supplier-portal
    npm run dev
    ```
    Access at `http://localhost:5174`

## 🔄 Usage Flow

1.  Open **Admin Portal**.
2.  Add a supplier (Name & Email).
3.  Click **"Send Invite"**.
4.  Supplier receives **Email 1** (Link) and **Email 2** (Access Code).
5.  Supplier clicks link -> redirected to **Supplier Portal**.
6.  Supplier enters Access Code -> Uploads PDF.
7.  Admin Portal updates status to **SUBMITTED**.
8.  Admin views/downloads the file.
