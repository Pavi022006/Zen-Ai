document.addEventListener('DOMContentLoaded', () => {
    const form = document.getElementById('launch-form');
    const imageUpload = document.getElementById('image-upload');
    const dropZone = document.getElementById('drop-zone');
    const imagePreview = document.getElementById('image-preview');
    const uploadPlaceholder = document.getElementById('upload-placeholder');
    const removeImageBtn = document.getElementById('remove-image');

    const generateBtn = document.getElementById('generate-btn');
    const btnText = document.querySelector('.btn-text');
    const spinner = document.getElementById('loading-spinner');

    const outputContent = document.getElementById('output-content');
    const copyBtn = document.getElementById('copy-btn');

    let selectedFile = null;

    // --- Drag and Drop Logic ---
    dropZone.addEventListener('click', (e) => {
        if (e.target !== removeImageBtn) {
            imageUpload.click();
        }
    });

    dropZone.addEventListener('dragover', (e) => {
        e.preventDefault();
        dropZone.classList.add('dragover');
    });

    dropZone.addEventListener('dragleave', () => {
        dropZone.classList.remove('dragover');
    });

    dropZone.addEventListener('drop', (e) => {
        e.preventDefault();
        dropZone.classList.remove('dragover');

        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            handleFileSelect(e.dataTransfer.files[0]);
        }
    });

    imageUpload.addEventListener('change', (e) => {
        if (e.target.files && e.target.files.length > 0) {
            handleFileSelect(e.target.files[0]);
        }
    });

    removeImageBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        selectedFile = null;
        imageUpload.value = '';
        imagePreview.src = '';
        imagePreview.classList.add('hidden');
        removeImageBtn.classList.add('hidden');
        uploadPlaceholder.classList.remove('hidden');
    });

    async function handleFileSelect(file) {
        if (!file.type.startsWith('image/')) {
            alert('Please select a valid image file.');
            return;
        }

        selectedFile = file;
        const reader = new FileReader();

        reader.onload = (e) => {
            imagePreview.src = e.target.result;
            imagePreview.classList.remove('hidden');
            removeImageBtn.classList.remove('hidden');
            uploadPlaceholder.classList.add('hidden');
        };
        reader.readAsDataURL(file);

        // --- NEW AUTO-ENHANCE PIPELINE ---

        // 1. Show enhancing state over the image
        const overlay = document.getElementById('enhancing-overlay');
        const imgComp = document.getElementById('image-comparison');
        const dropZ = document.getElementById('drop-zone');

        dropZ.classList.add('hidden');
        imgComp.classList.remove('hidden');

        document.getElementById('original-img').src = URL.createObjectURL(file);
        document.getElementById('enhanced-img').src = '';
        overlay.classList.remove('hidden');

        // Disable main generation button while enhancing
        setLoadingState(true);
        btnText.textContent = 'Enhancing Background...';

        try {
            const formData = new FormData();
            formData.append('image', file);

            // 2. Call the enhancement API
            const response = await fetch('/api/enhance-image', {
                method: 'POST',
                body: formData
            });
            const data = await response.json();

            if (response.ok && data.success) {
                // 3. Update the UI with the professional image
                const enhancedSrc = 'data:image/png;base64,' + data.enhanced_image;
                document.getElementById('enhanced-img').src = enhancedSrc;
                overlay.classList.add('hidden');

                // Allow user to download the transparent/white bg png if they want
                const dlBtn = document.getElementById('download-enhanced');
                dlBtn.href = enhancedSrc;
                dlBtn.download = 'professional_product_image.png';
                dlBtn.classList.remove('hidden');

                // 4. Convert base64 back to a File object 
                // so the main form can use the *enhanced* image for the AI analysis
                const res = await fetch(enhancedSrc);
                const blob = await res.blob();
                selectedFile = new File([blob], "enhanced_product.png", { type: 'image/png' });

                // 5. Automatically trigger the main generate launch package flow!
                setLoadingState(false);
                generateBtn.click();
            } else {
                throw new Error("Enhancement failed");
            }
        } catch (error) {
            console.error("Auto-enhance failed, falling back to original image:", error);
            overlay.classList.add('hidden');
            imgComp.classList.add('hidden');
            dropZ.classList.remove('hidden');
            alert("Failed to professionalize background. Using original image.");

            setLoadingState(false);
            generateBtn.click();
        }
    }

    // --- Form Submission Logic ---
    form.addEventListener('submit', async (e) => {
        e.preventDefault();

        const description = document.getElementById('product-description').value.trim();

        if (!selectedFile && !description) {
            alert('Please provide either a product photo or a description!');
            return;
        }

        // Set Loading State
        setLoadingState(true);

        const formData = new FormData();
        if (selectedFile) {
            formData.append('image', selectedFile);
        }
        if (description) {
            formData.append('description', description);
        }

        try {
            outputContent.innerHTML = `
                <div class="empty-state">
                    <div class="spinner" style="width: 40px; height: 40px; border-width: 4px; margin-bottom: 1rem;"></div>
                    <p>AI is analyzing your product and generating the launch package...</p>
                    <p style="font-size: 0.85em; color: var(--text-muted);">This usually takes 15-30 seconds.</p>
                </div>
            `;

            const response = await fetch('/api/launch', {
                method: 'POST',
                body: formData
            });

            const data = await response.json();

            if (response.ok && data.success) {
                // Parse markdown to HTML
                const parsedHTML = marked.parse(data.result);
                outputContent.innerHTML = parsedHTML;
                copyBtn.classList.remove('hidden');
            } else {
                throw new Error(data.detail || 'Unknown error occurred.');
            }

        } catch (error) {
            console.error('Error:', error);
            outputContent.innerHTML = `
                <div class="empty-state" style="color: var(--danger);">
                    <div class="empty-icon" style="opacity:1;">⚠️</div>
                    <h3>Generation Failed</h3>
                    <p>${error.message}</p>
                </div>
            `;
            copyBtn.classList.add('hidden');
        } finally {
            setLoadingState(false);
        }
    });

    function setLoadingState(isLoading) {
        generateBtn.disabled = isLoading;
        if (isLoading) {
            btnText.textContent = 'Generating...';
            spinner.classList.remove('hidden');
        } else {
            btnText.textContent = 'Generate Launch Package';
            spinner.classList.add('hidden');
        }
    }

    // --- Copy Logic ---
    copyBtn.addEventListener('click', () => {
        // Copy the raw text representation
        const targetText = outputContent.innerText;
        navigator.clipboard.writeText(targetText).then(() => {
            const originalText = copyBtn.innerHTML;
            copyBtn.innerHTML = '✅ Copied!';
            setTimeout(() => {
                copyBtn.innerHTML = originalText;
            }, 2000);
        }).catch(err => {
            console.error('Failed to copy: ', err);
            alert('Failed to copy to clipboard.');
        });
    });

    // ==========================================
    // MARKETPLACE GENERATOR LOGIC
    // ==========================================
    const btnGenerateMarket = document.getElementById('btn-generate-market');
    const marketSpinner = document.getElementById('market-spinner');
    const marketBtnText = document.getElementById('market-btn-text');
    const marketDetailsInput = document.getElementById('market-product-details');
    // Removed old select element reference
    const marketTabsHeader = document.getElementById('market-tabs');
    const marketTabContent = document.getElementById('market-tab-content');

    let currentMarketResults = {};

    // Chip Selection Logic
    const platformChips = document.querySelectorAll('.platform-chip');
    platformChips.forEach(chip => {
        chip.addEventListener('click', () => {
            chip.classList.toggle('selected');
        });
    });

    btnGenerateMarket.addEventListener('click', async () => {
        const productDetails = marketDetailsInput.value.trim();
        // Get selected platforms from chips instead of select
        const selectedOptions = Array.from(document.querySelectorAll('.platform-chip.selected')).map(chip => chip.dataset.platform);

        if (!productDetails) {
            alert('Please enter some product details or generate the base package first.');
            return;
        }
        if (selectedOptions.length === 0) {
            alert('Please select at least one platform.');
            return;
        }

        // UI Loading State
        btnGenerateMarket.disabled = true;
        marketSpinner.classList.remove('hidden');
        marketBtnText.textContent = 'Generating Listings...';

        marketTabContent.innerHTML = `
            <div class="empty-state">
                <div class="spinner" style="width: 40px; height: 40px; border-width: 4px; margin-bottom: 1rem;"></div>
                <p>Generating optimized listings for selected platforms... (This takes a few seconds)</p>
            </div>
        `;
        marketTabsHeader.innerHTML = '';

        try {
            const response = await fetch('/api/generate-listing', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ productDetails, platforms: selectedOptions })
            });

            const data = await response.json();
            if (response.ok && data.success) {
                currentMarketResults = data.results;
                renderMarketplaceTabs(currentMarketResults);
            } else {
                throw new Error(data.detail || 'Failed to generate listings.');
            }
        } catch (error) {
            marketTabContent.innerHTML = `
                <div class="empty-state" style="color: var(--danger);">
                    <div class="empty-icon" style="opacity:1;">⚠️</div>
                    <h3>Generation Failed</h3>
                    <p>${error.message}</p>
                </div>
            `;
        } finally {
            btnGenerateMarket.disabled = false;
            marketSpinner.classList.add('hidden');
            marketBtnText.textContent = 'Generate Listings & Validate';
        }
    });

    function renderMarketplaceTabs(results) {
        marketTabsHeader.innerHTML = '';
        marketTabContent.innerHTML = '';

        const platforms = Object.keys(results);
        if (platforms.length === 0) return;

        // --- Render Comparison Tab First ---
        const compTabBtn = document.createElement('button');
        compTabBtn.className = 'tab-btn active';
        compTabBtn.textContent = 'Comparison Overview';
        compTabBtn.style.padding = "0.5rem 1rem";
        compTabBtn.style.border = "none";
        compTabBtn.style.backgroundColor = "var(--accent)";
        compTabBtn.style.color = "white";
        compTabBtn.style.borderRadius = "var(--radius)";
        compTabBtn.style.cursor = "pointer";

        compTabBtn.onclick = () => {
            document.querySelectorAll('.tab-btn').forEach(btn => {
                btn.style.backgroundColor = "transparent";
                btn.style.color = "var(--text)";
            });
            compTabBtn.style.backgroundColor = "var(--accent)";
            compTabBtn.style.color = "white";

            document.querySelectorAll('.tab-pane').forEach(pane => pane.style.display = 'none');
            document.getElementById('pane-comparison').style.display = 'block';
        };
        marketTabsHeader.appendChild(compTabBtn);

        // Build Comparison Table HTML
        let compHtml = `<div style="overflow-x: auto;"><table style="width: 100%; border-collapse: collapse; text-align: left; font-size: 0.9rem;">`;
        compHtml += `<thead><tr style="border-bottom: 2px solid var(--border-color);"><th style="padding: 0.5rem;">Platform</th><th style="padding: 0.5rem;">Suggested Category</th><th style="padding: 0.5rem;">Suggested Price</th><th style="padding: 0.5rem;">Optimized Title</th></tr></thead><tbody>`;

        platforms.forEach(platform => {
            const d = results[platform];
            compHtml += `<tr style="border-bottom: 1px solid var(--border-color);">
                <td style="padding: 0.5rem; font-weight: 500; color: var(--primary-color);">${platform}</td>
                <td style="padding: 0.5rem;">${d.Category || '-'}</td>
                <td style="padding: 0.5rem;">${d.SuggestedPriceRange || '-'}</td>
                <td style="padding: 0.5rem;">${d.OptimizedTitle || '-'}</td>
            </tr>`;
        });
        compHtml += `</tbody></table></div>`;

        const compPane = document.createElement('div');
        compPane.id = 'pane-comparison';
        compPane.className = 'tab-pane';
        compPane.style.display = 'block';
        compPane.innerHTML = compHtml;
        marketTabContent.appendChild(compPane);

        // --- Render Individual Platform Tabs ---
        platforms.forEach((platform) => {
            // Create Tab
            const tabBtn = document.createElement('button');
            tabBtn.className = 'tab-btn';
            tabBtn.textContent = platform;
            tabBtn.style.padding = "0.5rem 1rem";
            tabBtn.style.border = "none";
            tabBtn.style.backgroundColor = "transparent";
            tabBtn.style.color = "var(--text)";
            tabBtn.style.borderRadius = "var(--radius)";
            tabBtn.style.cursor = "pointer";

            tabBtn.onclick = () => {
                document.querySelectorAll('.tab-btn').forEach(btn => {
                    btn.style.backgroundColor = "transparent";
                    btn.style.color = "var(--text)";
                });
                tabBtn.style.backgroundColor = "var(--accent)";
                tabBtn.style.color = "white";

                document.querySelectorAll('.tab-pane').forEach(pane => pane.style.display = 'none');
                document.getElementById(`pane-${platform}`).style.display = 'block';
            };
            marketTabsHeader.appendChild(tabBtn);

            // Create Content Pane
            const data = results[platform];
            const pane = document.createElement('div');
            pane.id = `pane-${platform}`;
            pane.className = 'tab-pane';
            pane.style.display = 'none';

            let complianceWarnings = '';
            if (data.ComplianceNotes && data.ComplianceNotes.length > 0) {
                complianceWarnings = `
                    <div style="background: rgba(235, 171, 52, 0.1); border-left: 4px solid #ebab34; padding: 1rem; margin-bottom: 1rem; border-radius: 4px;">
                        <strong style="color: #ebab34;">⚠️ Compliance Warnings</strong>
                        <ul style="margin-top: 0.5rem; margin-bottom: 0;">
                            ${data.ComplianceNotes.map(note => `<li>${note}</li>`).join('')}
                        </ul>
                    </div>
                `;
            }

            let missingFields = '';
            if (data.MissingRequiredFields && data.MissingRequiredFields.length > 0) {
                missingFields = `
                    <div style="background: rgba(235, 64, 52, 0.1); border-left: 4px solid #eb4034; padding: 1rem; margin-bottom: 1rem; border-radius: 4px;">
                        <strong style="color: #eb4034;">❌ Missing Required Fields</strong>
                        <ul style="margin-top: 0.5rem; margin-bottom: 0;">
                            ${data.MissingRequiredFields.map(field => `<li>${field}</li>`).join('')}
                        </ul>
                    </div>
                `;
            }

            pane.innerHTML = `
                ${complianceWarnings}
                ${missingFields}
                
                <div style="display: flex; gap: 1rem; margin-bottom: 1.5rem; justify-content: flex-end;">
                     <button onclick="exportJSON('${platform}')" class="secondary-btn" style="padding: 0.5rem; font-size: 0.8rem;">📥 JSON</button>
                     <button onclick="exportCSV('${platform}')" class="secondary-btn" style="padding: 0.5rem; font-size: 0.8rem;">📊 CSV</button>
                     <button onclick="copyListing('${platform}')" class="secondary-btn" style="padding: 0.5rem; font-size: 0.8rem;" id="copy-lst-${platform}">📋 Copy Text</button>
                </div>

                <div class="editable-listing" style="display: flex; flex-direction: column; gap: 1rem;">
                    <div>
                        <label><strong>Optimized Title</strong></label>
                        <input type="text" value="${(data.OptimizedTitle || '').replace(/"/g, '&quot;')}" class="input-modern" style="width:100%; font-weight: bold;">
                    </div>
                    <div>
                        <label><strong>Suggested Category</strong></label>
                        <input type="text" value="${(data.Category || '').replace(/"/g, '&quot;')}" class="input-modern" style="width:100%;">
                    </div>
                    <div>
                        <label><strong>Suggested Price Range</strong></label>
                         <input type="text" value="${(data.SuggestedPriceRange || '').replace(/"/g, '&quot;')}" class="input-modern" style="width:100%;">
                    </div>
                    <div>
                        <label><strong>Bullet Points / Highlights</strong></label>
                        <textarea rows="5" class="input-modern" style="width:100%; white-space: pre-wrap;">${(data.BulletPoints || []).join('\n• ')}</textarea>
                    </div>
                    <div>
                        <label><strong>Short Description</strong></label>
                        <textarea rows="2" class="input-modern" style="width:100%;">${data.ShortDescription || ''}</textarea>
                    </div>
                    <div>
                        <label><strong>Full Description</strong></label>
                        <textarea rows="8" class="input-modern" style="width:100%; white-space: pre-wrap;">${data.FullDescription || ''}</textarea>
                    </div>
                    <div>
                        <label><strong>Backend Search Keywords</strong></label>
                        <textarea rows="2" class="input-modern" style="width:100%;">${(data.SearchKeywords || []).join(', ')}</textarea>
                    </div>
                </div>

                <!-- ─── PUBLISH SECTION ─── -->
                <div id="publish-section-${platform}" style="margin-top: 2rem; border-top: 1px solid var(--border-color); padding-top: 1.5rem;">
                    <div style="display: flex; align-items: center; gap: 1rem; flex-wrap: wrap;">
                        <div>
                            <strong style="font-size: 1rem;">🚀 Publish to ${platform}</strong>
                            <p style="color: var(--text-muted); font-size: 0.85rem; margin: 0.2rem 0 0 0;">Validate and publish this listing directly to ${platform}.</p>
                        </div>
                        <div style="margin-left: auto; display: flex; gap: 0.7rem; flex-wrap: wrap;">
                            <button onclick="publishProduct('${platform}')" class="primary-btn" id="pub-btn-${platform}" style="padding: 0.5rem 1.4rem; font-size: 0.9rem;">
                                ⚡ Publish Now
                            </button>
                            <button onclick="exportForPlatform('${platform}')" class="secondary-btn" style="padding: 0.5rem 1rem; font-size: 0.85rem;">
                                📤 Export
                            </button>
                        </div>
                    </div>
                    <!-- Status message injected here on publish -->
                    <div id="pub-status-${platform}" style="margin-top: 1rem; display: none;"></div>
                </div>
            `;
            marketTabContent.appendChild(pane);
        });
    }

    // Export Handlers injected globally
    window.exportJSON = (platform) => {
        const data = currentMarketResults[platform];
        const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(data, null, 2));
        const downloadAnchorNode = document.createElement('a');
        downloadAnchorNode.setAttribute("href", dataStr);
        downloadAnchorNode.setAttribute("download", platform.toLowerCase() + "_listing.json");
        document.body.appendChild(downloadAnchorNode);
        downloadAnchorNode.click();
        downloadAnchorNode.remove();
    };

    window.exportCSV = (platform) => {
        const data = currentMarketResults[platform];
        let csvContent = "data:text/csv;charset=utf-8,Field,Value\n";

        const escapeCSV = (str) => '"' + String(str).replace(/"/g, '""') + '"';

        csvContent += `PlatformName,${escapeCSV(data.PlatformName)}\n`;
        csvContent += `OptimizedTitle,${escapeCSV(data.OptimizedTitle)}\n`;
        csvContent += `Category,${escapeCSV(data.Category)}\n`;
        csvContent += `SuggestedPriceRange,${escapeCSV(data.SuggestedPriceRange)}\n`;
        csvContent += `ShortDescription,${escapeCSV(data.ShortDescription)}\n`;
        csvContent += `FullDescription,${escapeCSV(data.FullDescription)}\n`;
        csvContent += `BulletPoints,${escapeCSV((data.BulletPoints || []).join(' | '))}\n`;
        csvContent += `SearchKeywords,${escapeCSV((data.SearchKeywords || []).join(', '))}\n`;

        const encodedUri = encodeURI(csvContent);
        const link = document.createElement("a");
        link.setAttribute("href", encodedUri);
        link.setAttribute("download", platform.toLowerCase() + "_listing.csv");
        document.body.appendChild(link);
        link.click();
        link.remove();
    };

    window.copyListing = (platform) => {
        const data = currentMarketResults[platform];
        let copyText = `[ ${platform.toUpperCase()} LISTING ]\n\n`;
        copyText += `TITLE: ${data.OptimizedTitle}\n`;
        copyText += `CATEGORY: ${data.Category}\n\n`;
        copyText += `BULLET POINTS:\n• ${(data.BulletPoints || []).join('\n• ')}\n\n`;
        copyText += `SHORT DESCRIPTION:\n${data.ShortDescription}\n\n`;
        copyText += `FULL DESCRIPTION:\n${data.FullDescription}\n\n`;
        copyText += `KEYWORDS:\n${(data.SearchKeywords || []).join(', ')}\n`;

        navigator.clipboard.writeText(copyText).then(() => {
            const btn = document.getElementById(`copy-lst-${platform}`);
            const og = btn.innerHTML;
            btn.innerHTML = '✅ Copied!';
            setTimeout(() => btn.innerHTML = og, 2000);
        });
    };

    // Auto-fill feature: If step 2 finishes, populate step 3 automatically.
    // We hook into the existing form response logic
    const oldFetch = window.fetch;
    window.fetch = async function () {
        const response = await oldFetch.apply(this, arguments);
        const clone = response.clone();

        if (arguments[0] === '/api/launch' && arguments[1].method === 'POST') {
            clone.json().then(data => {
                if (data.success && data.result) {
                    marketDetailsInput.value = data.result; // Pre-fill the marketplace textarea with the generated base package
                    // Scroll down to indicate next step
                    document.querySelector('.marketplace-module').scrollIntoView({ behavior: 'smooth' });

                    // Auto-trigger marketplace generation
                    btnGenerateMarket.click();
                }
            }).catch(e => console.error(e));
        }
        return response;
    };

});

// ─────────────────────────────────────────────
// Platform Publishing Engine (Frontend)
// ─────────────────────────────────────────────

function getStatusCard(res) {
    const statusStyles = {
        published: { color: '#22c55e', icon: '✅', label: 'Published Successfully' },
        draft_created: { color: '#3b82f6', icon: '📝', label: 'Draft Created' },
        export_ready: { color: '#f59e0b', icon: '📤', label: 'Ready for Manual Upload' },
        auth_required: { color: '#8b5cf6', icon: '🔐', label: 'Connect Account Required' },
        validation_failed: { color: '#ef4444', icon: '❌', label: 'Validation Failed' },
    };
    const s = statusStyles[res.status] || { color: '#94a3b8', icon: 'ℹ️', label: res.status };

    let extraHtml = '';

    if (res.errors && res.errors.length > 0) {
        extraHtml += `<ul style="margin: 0.5rem 0 0 1.2rem; color: #ef4444;">` +
            res.errors.map(e => `<li style="font-size:0.85rem;">${e}</li>`).join('') + `</ul>`;
    }

    if (res.instructions && res.instructions.length > 0) {
        extraHtml += `<div style="margin-top:1rem;"><strong style="font-size:0.85rem;color:var(--text-muted);">NEXT STEPS:</strong>
            <ol style="margin:0.5rem 0 0 1.2rem; color: var(--text-muted); font-size:0.83rem; line-height:1.6;">` +
            res.instructions.map(step => `<li>${step}</li>`).join('') + `</ol></div>`;
    }

    if (res.listing_id) {
        extraHtml += `<div style="margin-top:0.6rem; font-size:0.85rem; color:var(--text-muted);">
            📋 Listing ID: <code style="color: ${s.color};">${res.listing_id}</code></div>`;
    }

    if (res.next_step) {
        extraHtml += `<p style="margin:0.5rem 0 0 0; font-size:0.85rem; color:var(--text-muted);">👉 ${res.next_step}</p>`;
    }

    if (res.export_data) {
        const exportStr = encodeURIComponent(JSON.stringify(res.export_data, null, 2));
        extraHtml += `<a href="data:text/json;charset=utf-8,${exportStr}" download="${res.platform}_export.json"
            class="secondary-btn" style="display:inline-block; margin-top:0.8rem; padding:0.4rem 1rem; font-size:0.8rem;">
            📥 Download Export JSON</a>`;
    }

    return `<div style="border-left: 4px solid ${s.color}; background: ${s.color}18; border-radius: 6px; padding: 1rem;">
        <div style="display:flex; align-items:center; gap:0.5rem; margin-bottom:0.4rem;">
            <span style="font-size:1.2rem;">${s.icon}</span>
            <strong style="color:${s.color}; font-size:0.95rem;">${s.label}</strong>
        </div>
        <p style="margin:0; font-size:0.9rem; color:var(--text);">${res.message}</p>
        ${extraHtml}
    </div>`;
}

window.publishProduct = async function (platform) {
    const data = window.currentMarketResults && window.currentMarketResults[platform];
    if (!data) {
        alert(`No listing data found for ${platform}. Please generate the listing first.`);
        return;
    }

    const btn = document.getElementById(`pub-btn-${platform}`);
    const statusDiv = document.getElementById(`pub-status-${platform}`);

    btn.disabled = true;
    btn.innerHTML = '⏳ Publishing...';
    statusDiv.style.display = 'none';

    try {
        const response = await fetch('/api/publish', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                platform: platform,
                listing_data: data,
                credentials: null // In a real app, pull from stored seller account state
            })
        });
        const result = await response.json();
        statusDiv.innerHTML = getStatusCard(result);
        statusDiv.style.display = 'block';
    } catch (err) {
        statusDiv.innerHTML = getStatusCard({
            status: 'validation_failed',
            message: `Network error: ${err.message}`
        });
        statusDiv.style.display = 'block';
    } finally {
        btn.disabled = false;
        btn.innerHTML = '⚡ Publish Now';
    }
};

window.exportForPlatform = function (platform) {
    const data = window.currentMarketResults && window.currentMarketResults[platform];
    if (!data) return;
    const payload = { platform, ...data, exported_at: new Date().toISOString() };
    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(payload, null, 2));
    const a = document.createElement('a');
    a.setAttribute("href", dataStr);
    a.setAttribute("download", platform.toLowerCase() + "_export.json");
    document.body.appendChild(a);
    a.click();
    a.remove();
};
