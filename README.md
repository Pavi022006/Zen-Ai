# AI Product Launch Studio — Seller Studio

An AI-powered product launch engine that analyzes your product photo, generates marketplace-ready listings, and publishes to multiple e-commerce platforms.

## Features

- 📸 **Image Enhancement** — Upload a product photo and get automatic background removal + professional white background.
- 🤖 **AI Analysis** — Uses Groq's Llama 4 Scout vision model to identify the product and generate a launch package.
- 🛒 **Multi-Platform Listings** — Generate optimized listings for Amazon, Flipkart, Shopify, Meesho, Etsy, eBay, Ajio, and Myntra.
- 🚀 **Platform Publishing Engine** — Validate and publish/export listings to each platform with one click.
- 🔐 **Seller Studio Login** — Secure account management before accessing the studio.

## Quick Start

### 1. Install Dependencies

```bash
pip install fastapi uvicorn python-multipart Pillow rembg onnxruntime groq
```

### 2. Set Your Groq API Key

Get a free API key from [console.groq.com](https://console.groq.com).

**Option A — Environment variable (recommended):**
```bash
# Windows
set GROQ_API_KEY=your_key_here

# Linux / macOS
export GROQ_API_KEY=your_key_here
```

**Option B — Edit the code:**
Open `product_launch_assistant.py` and update line 83 to pass your key directly.

### 3. Run the Server

```bash
python product_launch_assistant.py
```

Then open: **http://localhost:8000/**

---

## Tech Stack

- **Backend:** Python, FastAPI, Uvicorn
- **AI/Vision:** Groq API (`meta-llama/llama-4-scout-17b-16e-instruct`, `llama-3.3-70b-versatile`)
- **Image Processing:** rembg, Pillow
- **Frontend:** Vanilla HTML, CSS, JavaScript, Marked.js
