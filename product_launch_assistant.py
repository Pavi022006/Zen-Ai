import os
import sys
import io
import base64
import uvicorn
from fastapi import FastAPI, UploadFile, File, Form, HTTPException
from fastapi.staticfiles import StaticFiles
from fastapi.middleware.cors import CORSMiddleware
import traceback

try:
    import groq
    from PIL import Image, ImageFilter
    from rembg import remove as rembg_remove
except ImportError as e:
    print(f"Missing dependency: {e}")
    print("Please install: pip install groq pillow fastapi uvicorn python-multipart rembg onnxruntime")
    sys.exit(1)


# ─────────────────────────────────────────────
# Image Enhancement Helper
# ─────────────────────────────────────────────
# Initialize rembg session globally so it only loads the model once
try:
    from rembg import new_session
    rembg_session = new_session("u2net") # Use standard u2net for high accuracy
except Exception as e:
    print(f"Warning: Could not load rembg session: {e}. Fallback to default.")
    rembg_session = None

def enhance_product_image(pil_image: Image.Image) -> str:
    """
    Removes the existing background from the product photo and replaces it
    with a clean professional white background suitable for marketplace listings.
    Returns a base64-encoded PNG string.
    """
    # 1. Convert to RGBA so rembg can detect transparent pixels
    img_rgba = pil_image.convert("RGBA")
    
    # 2. Remove background using the accurate session
    removed_bg = rembg_remove(
        img_rgba, 
        session=rembg_session,
        alpha_matting=True,
        alpha_matting_foreground_threshold=250,
        alpha_matting_background_threshold=10,
        alpha_matting_erode_size=10
    )

    # 3. Crop to the tightest bounding box of the product
    bbox = removed_bg.getbbox()
    if bbox:
        removed_bg = removed_bg.crop(bbox)

    # 4. Scale to fit inside 900x900 while preserving aspect ratio (no distortion!)
    product_w, product_h = removed_bg.size
    scale = min(900 / product_w, 900 / product_h)
    new_w, new_h = int(product_w * scale), int(product_h * scale)
    resized_product = removed_bg.resize((new_w, new_h), Image.LANCZOS)

    # 5. Create 1000x1000 white canvas and center the product
    canvas = Image.new("RGBA", (1000, 1000), (255, 255, 255, 255))
    x_off = (1000 - new_w) // 2
    y_off = (1000 - new_h) // 2

    # Slight edge feathering for a clean look
    alpha = resized_product.split()[3]
    alpha = alpha.filter(ImageFilter.GaussianBlur(radius=1.0))
    canvas.paste(resized_product, (x_off, y_off), mask=alpha)

    # 6. Convert to RGB and encode to base64 PNG
    final_image = canvas.convert("RGB")
    buffer = io.BytesIO()
    final_image.save(buffer, format="PNG", optimize=True)
    buffer.seek(0)
    img_base64 = base64.b64encode(buffer.getvalue()).decode("utf-8")
    return img_base64


# ─────────────────────────────────────────────
# AI Product Launch Core
# ─────────────────────────────────────────────
class ProductLaunchAssistant:
    def __init__(self, api_key=None):
        if not api_key or api_key == "YOUR_GROQ_API_KEY_HERE":
            api_key = os.environ.get("GROQ_API_KEY")
        if not api_key:
            raise ValueError("GROQ_API_KEY environment variable not set. Please provide a Groq API Key.")
            
        self.client = groq.Groq(api_key=api_key)
        self.vision_model = "meta-llama/llama-4-scout-17b-16e-instruct"
        self.text_model = "llama-3.3-70b-versatile"
        print("Groq AI Assistant initialized successfully.")

    def generate_launch_package(self, image_img=None, description=None):
        if not image_img and not description:
            raise ValueError("You must provide either an image or a description.")

        messages = []
        content_payload = []
        
        if description:
            content_payload.append({"type": "text", "text": f"Additional product description/context: {description}"})
            
        if image_img:
            # Groq Vision requires base64 encoded images with data URI
            buffer = io.BytesIO()
            image_img.convert("RGB").save(buffer, format="JPEG")
            img_b64 = base64.b64encode(buffer.getvalue()).decode("utf-8")
            img_uri = f"data:image/jpeg;base64,{img_b64}"
            content_payload.append({
                "type": "image_url",
                "image_url": {
                    "url": img_uri
                }
            })

        prompt = """
        You are an AI Product Launch Assistant that helps small sellers create a complete e-commerce listing from a single product photo or description.

        Your task is to analyze the provided product image and/or description and generate a full marketplace-ready product launch package.

        Format your final output clearly, following these EXACT 8 steps:

        Step 1 – Product Identification
        • Identify the product type and name
        • Detect material, color, and possible use cases
        • Estimate approximate dimensions and weight
        • Provide a confidence level for your identification

        Step 2 – Marketplace Listing Creation
        Generate an optimized listing suitable for Amazon India and Flipkart:
        • Product Title (SEO optimized, 150-200 characters max)
        • 5 Key Bullet Points (Highlighting features, benefits, and use cases)
        • Detailed Product Description (Persuasive and informative)
        • Suggested Keywords for search ranking (Comma separated)

        Step 3 – Category Suggestion
        Suggest the most appropriate marketplace Category and Sub-category based on standard Amazon/Flipkart category trees.

        Step 4 – Product Image Enhancement
        Suggest professional image improvements for a seller to commission:
        • Background removal instructions (e.g., pure white RGB 255,255,255)
        • 3-4 additional photo angles to capture
        • 2 lifestyle image ideas showing the product in use
        • 1-2 infographic style images explaining key features

        Step 5 – Packaging Design
        Based on the estimated dimensions from Step 1:
        • Suggest the ideal packaging type (box / pouch / bottle / carton)
        • Generate recommended packaging size (L x W x H in cm or inches)
        • Provide packaging template instructions compatible with dieline tools (like templatemaker.nl)
        • Suggest label layout elements (brand name, ingredients, barcode, usage instructions)

        Step 6 – Compliance Check (India)
        Check possible compliance requirements for selling this in India:
        • BIS certification needs
        • FSSAI (if it's a food, supplement, or ingestible)
        • Standard labeling requirements (Legal Metrology Act - MRP, manufacturing date, expiry)
        • Any other safety or material compliances

        Step 7 – Competitive Pricing
        Based on standard Indian e-commerce market rates for similar items:
        • Estimate the average market price (in INR)
        • Provide a competitive price range
        • Recommend an exact selling price

        Step 8 – Final Output Review
        Ensure the output is beautifully formatted in Markdown so the seller can copy-paste it directly.
        """
        
        content_payload.append({"type": "text", "text": prompt})
        messages.append({"role": "user", "content": content_payload})

        import time
        max_retries = 3
        
        # Decide which model to use. Vision model if image is present, otherwise Text model.
        target_model = self.vision_model if image_img else self.text_model
        
        for attempt in range(max_retries):
            try:
                response = self.client.chat.completions.create(
                    model=target_model,
                    messages=messages,
                    temperature=0.7,
                    max_completion_tokens=2048
                )
                return response.choices[0].message.content
            except Exception as e:
                error_msg = str(e)
                if "429" in error_msg or "Rate limit" in error_msg:
                    if attempt < max_retries - 1:
                        print(f"Rate limited on main generation. Waiting 10s to recover (Attempt {attempt + 1})...")
                        time.sleep(10.0) # Groq rate limits are usually shorter
                    else:
                        raise Exception(f"Rate Limit exhausted after {max_retries} attempts: {error_msg}")
                else:
                    raise Exception(f"Error generating content from Groq API: {e}")
    def generate_marketplace_listing(self, product_details: str, platform: str):
        PLATFORM_CONFIG = {
            "Amazon": "Focus on highly optimized SEO titles, rich bullet points explaining features and benefits, backend search terms, and structured A+ content style descriptions.",
            "Flipkart": "Concise and clear titles, crisp feature highlights in bullet points, and an easy-to-read specification format that appeals to Indian consumers.",
            "Meesho": "Simple, highly attractive, easy-to-understand language optimized for budget and mass-market audience. Focus strongly on value, durability, and affordability.",
            "Shopify": "Clean, branded storytelling in the description. Conversion-focused product copy that builds brand loyalty. Avoid marketplace jargon; sound like a premium independent store.",
            "Ajio": "Fashion and lifestyle-oriented style. Use trendy, modern language emphasizing style, fit, and aesthetic appeal suitable for a fashion-conscious audience.",
            "Myntra": "Fashion and apparel friendly. Highly attribute-focused content, clearly laying out fabric, care instructions, fit, and occasion-wear.",
            "Etsy": "Handmade, creative, and artisan-focused tone. Highlight the craftsmanship, unique qualities, and personal touch of the product.",
            "eBay": "Direct, specification-friendly, and highly searchable product listing format. Clearly state condition, technical details, and core functionalities."
        }

        # Retrieve specific platform logic, or use a fallback if not explicitly defined
        platform_logic = PLATFORM_CONFIG.get(str(platform), "If explicit detailed rules for this platform are minimal, generate the best possible generic marketplace-ready description according to standard e-commerce best practices, and append '(Limited rule coverage applied)' to ComplianceNotes.")

        prompt = f"""
        You are an elite E-commerce Marketplace Expert. Based on the following structured product details:
        PRODUCT DETAILS:
        {product_details}

        Generate a perfect, highly-converting listing tailored SPECIFICALLY for the platform: '{platform}'.

        PLATFORM LOGIC TO APPLY:
        - {platform_logic}

        VALIDATION & COMPLIANCE RULES:
        - NO prohibited claims or keyword stuffing.
        - NO medical claims unless explicitly stated as certified.
        - NO superlative claims ("best", "#1") without evidence.
        - Flag any compliance issues (BIS, FSSAI, MRP, expiry, etc.) in the 'ComplianceNotes' field.
        - If required details are missing, list them in 'MissingRequiredFields'.

        OUTPUT FORMAT:
        You MUST return ONLY valid JSON matching this exact structure:
        {{
            "PlatformName": "{platform}",
            "OptimizedTitle": "The title here",
            "Category": "Suggested Category > Subcategory",
            "BulletPoints": ["Point 1", "Point 2", "Point 3", "Point 4", "Point 5"],
            "ShortDescription": "1-2 lines summarizing the product.",
            "FullDescription": "The long, persuasive description tailored to {platform}'s style.",
            "SearchKeywords": ["kw1", "kw2", "kw3"],
            "ComplianceNotes": ["Note 1", "Note 2"],
            "MissingRequiredFields": ["Field 1"],
            "SuggestedPriceRange": "e.g., ₹1000 - ₹1500"
        }}
        Do NOT wrap the JSON in Markdown formatting like ```json ... ```, output the raw JSON string directly.

        """
        try:
            response = self.client.chat.completions.create(
                model=self.text_model, # Pure text generation, use the fast/versatile model
                messages=[
                    {"role": "system", "content": "You are a specialized e-commerce AI. You must ONLY output Raw JSON with no markdown blocks whatsoever."},
                    {"role": "user", "content": prompt}
                ],
                temperature=0.5,
                response_format={"type": "json_object"} # Force Groq to return JSON
            )
            text = response.choices[0].message.content.strip()
            
            # Remove markdown backticks if they still leak through
            if text.startswith("```json"): text = text[7:]
            if text.startswith("```"): text = text[3:]
            if text.endswith("```"): text = text[:-3]
            import json
            return json.loads(text.strip())
        except Exception as e:
            raise Exception(f"Failed to generate marketplace listing via Groq: {e}\nRaw output: {response.choices[0].message.content if 'response' in locals() else 'None'}")


# ─────────────────────────────────────────────
# Initialize AI Assistant
# ─────────────────────────────────────────────
try:
    assistant = ProductLaunchAssistant()
except Exception as e:
    print(f"Warning: Failed to initialize AI assistant: {e}")
    assistant = None


# ─────────────────────────────────────────────
# FastAPI Web Server
# ─────────────────────────────────────────────
app = FastAPI(title="AI Product Launch Engine API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/api/enhance-image")
async def enhance_image(image: UploadFile = File(...)):
    """
    Accepts a product image, removes its background, replaces it with a 
    professional white background, and returns the enhanced image as base64.
    """
    try:
        image_data = await image.read()
        pil_image = Image.open(io.BytesIO(image_data))
        enhanced_b64 = enhance_product_image(pil_image)
        return {"success": True, "enhanced_image": enhanced_b64}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=f"Image enhancement failed: {str(e)}")


@app.post("/api/launch")
async def launch_product(
    image: UploadFile = File(None),
    description: str = Form(None)
):
    if not assistant:
        raise HTTPException(status_code=500, detail="AI Assistant not initialized. Is GEMINI_API_KEY set?")
    if not image and not description:
        raise HTTPException(status_code=400, detail="Please provide either an image or a product description.")

    pil_image = None
    if image is not None and image.filename != "":
        try:
            image_data = await image.read()
            pil_image = Image.open(io.BytesIO(image_data))
        except Exception as e:
            raise HTTPException(status_code=400, detail=f"Invalid image format: {e}")

    try:
        import asyncio
        result = await asyncio.to_thread(assistant.generate_launch_package, pil_image, description)
        return {"success": True, "result": result}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))

from pydantic import BaseModel

class ListingRequest(BaseModel):
    productDetails: str
    platforms: list[str]

@app.post("/api/generate-listing")
async def generate_listing(req: ListingRequest):
    if not assistant:
        raise HTTPException(status_code=500, detail="AI Assistant not initialized.")
    if not req.productDetails or not req.platforms:
        raise HTTPException(status_code=400, detail="Product details and platforms are required.")

    results = {}
    import asyncio
    
    # Lower delay needed since user is selecting 4 platforms and Groq is faster.
    delay_between_requests = 2.0 if len(req.platforms) > 1 else 0.0

    try:
        for index, platform in enumerate(req.platforms):
            if index > 0 and delay_between_requests > 0:
                await asyncio.sleep(delay_between_requests)
            
            # Strong retry loop for 429 Rate Limit
            max_retries = 3
            for attempt in range(max_retries):
                try:
                    listing_data = await asyncio.to_thread(assistant.generate_marketplace_listing, req.productDetails, platform)
                    results[platform] = listing_data
                    break
                except Exception as e:
                    error_msg = str(e)
                    if "429" in error_msg or "Quota exceeded" in error_msg:
                        if attempt < max_retries - 1:
                            print(f"Rate limited on {platform}. Waiting 60s to recover...")
                            await asyncio.sleep(60.0) # Google requested backing off for >40 seconds
                        else:
                            raise Exception(f"Rate Limit exhausted: {error_msg}")
                    else:
                        raise e
                        
        return {"success": True, "results": results}
    except Exception as e:
        traceback.print_exc()
        raise HTTPException(status_code=500, detail=str(e))


# ─────────────────────────────────────────────
# Platform Publishing Engine Endpoint
# ─────────────────────────────────────────────
from publishing_engine import get_adapter

class PublishRequest(BaseModel):
    platform: str
    listing_data: dict
    credentials: dict | None = None

@app.post("/api/publish")
async def publish_listing(req: PublishRequest):
    """
    Validate and publish (or export) a listing to the specified platform.
    Uses the adapter pattern from publishing_engine.py.
    """
    adapter = get_adapter(req.platform)
    result = await asyncio.to_thread(adapter.publish, req.listing_data, req.credentials)
    return {"success": True, "platform": req.platform, **result}


from fastapi.responses import FileResponse, RedirectResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles

# Mount static ASSETS (css, js, images etc.) — NOT html=True so we control routing
app.mount("/static", StaticFiles(directory="static"), name="static_assets")

# ── Serve static files directly from root (js, css, fonts) ──
@app.get("/{filename:path}")
async def static_file(filename: str):
    """Serve any static file. / always redirects to /login."""
    import os
    # Root path → always show login
    if filename == "" or filename == "/":
        return FileResponse("static/login.html")
    
    # /app → main application
    if filename in ("app", "app/", "app/index.html"):
        return FileResponse("static/index.html")

    # Known static files (css, js, images, fonts, etc.)
    static_path = os.path.join("static", filename)
    if os.path.isfile(static_path):
        return FileResponse(static_path)

    # login.html alias
    if filename == "login.html":
        return FileResponse("static/login.html")

    # Fallback for SPA — serve main index for any app sub-route
    return FileResponse("static/index.html")


if __name__ == "__main__":
    print("=" * 62)
    print("  Starting Web Server ...")
    print("  URL: http://localhost:8000")
    print("  Make sure GEMINI_API_KEY is set before running.")
    print("=" * 62)
    uvicorn.run("product_launch_assistant:app", host="0.0.0.0", port=8000, reload=True)
