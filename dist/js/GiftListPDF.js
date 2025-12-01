const GiftListPDF = (function() {
    let instance;

    function createInstance() {
        // --- 私有属性 ---
        let _data = [];
        let _config = {
            itemsPerPage: 12, 
            fontFamily: "'KaiTi', 'SimSun', serif",
            page: { backgroundColor: '#FFD4D4', backgroundImage: null, borderColor: 'transparent', borderWidth: '0px', innerBackgroundColor: 'transparent' },
            name: { fontFamily: null, color: '#000000', fontSize: 40, letterSpacing: '8px' },
            label: { text: '贺 礼', fontFamily: null, color: '#FF6B6B', fontSize: 50, letterSpacing: '10px' },
            amount: { capitalFontFamily: null, capitalColor: '#000000', capitalFontSize: 24, capitalLetterSpacing: '4px', smallColor: '#666666', smallFontSize: 16, enableAutoFit: false, minCapitalFontSize: 10 },
            // ✨ 新增: 页脚配置
            footer: {
                enabled: true,
                fontFamily: null, // 默认使用全局字体
                fontSize: 14,
                color: '#333333',
                height: 10, // 页脚高度 (px)
                subtotalText: '本页小计:',
                totalText: '总计:',
                pageNumberText: {
                    prefix: '第',
                    divider: '/',
                    suffix: '页'
                }
            },
            loaderHTML: `<div id="gift-pdf-loader" style="position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(255,255,255,0.85);display:flex;justify-content:center;align-items:center;z-index:1001;"><p style="font-size:1.2em;color:#dc2626;font-weight:600;">正在生成PDF，请稍候...</p></div>`
        };

        const TEMP_CONTAINER_ID = 'gift-list-pdf-temp-container';
        const STYLE_TAG_ID = 'gift-list-pdf-styles';

        // --- 私有方法 ---
        function _showLoader() { document.body.insertAdjacentHTML('beforeend', _config.loaderHTML); }
        function _hideLoader() { const l = document.getElementById('gift-pdf-loader'); if (l) l.remove(); }
        function _cleanup() {
            const tempContainer = document.getElementById(TEMP_CONTAINER_ID); if (tempContainer) tempContainer.remove();
            const styleTag = document.getElementById(STYLE_TAG_ID); if (styleTag) styleTag.remove();
        }
        
        // ✨ 修改: 增加页脚相关样式
        function _generateStyles() {
            const existingStyle = document.getElementById(STYLE_TAG_ID); if (existingStyle) existingStyle.remove();
            const style = document.createElement('style'); style.id = STYLE_TAG_ID;
            
            style.innerHTML = `
                .gift-pdf-page {
                    position: relative; width: 1123px; height: 794px;
                    background-color: ${_config.page.backgroundColor};
                    display: flex; flex-direction: column; /* 页面改为垂直布局以容纳页脚 */
                    padding: 20px; box-sizing: border-box;
                    ${ _config.page.backgroundImage ? `background-image: url(${_config.page.backgroundImage}); background-size: cover; background-position: center;` : '' }
                }
                .gift-pdf-table {
                    display: flex; flex-direction: column;
                    width: 100%; flex: 1; /* 表格占据所有剩余空间 */
                    border: ${_config.page.borderWidth} solid ${_config.page.borderColor};
                    background-color: ${_config.page.innerBackgroundColor};
                }
                .gift-pdf-name-row, .gift-pdf-label-row, .gift-pdf-amount-row {
                    display: flex; width: 100%;min-height: 0;padding: 15px 0;line-height: 1;
                }
                .gift-pdf-name-row { flex: 2; border-bottom: ${_config.page.borderWidth} solid ${_config.page.borderColor}; }
                .gift-pdf-label-row { flex: 1; border-bottom: ${_config.page.borderWidth} solid ${_config.page.borderColor}; }
                .gift-pdf-amount-row { flex: 2; }

                .gift-pdf-name-cell, .gift-pdf-label-cell, .gift-pdf-amount-cell {
                    display: flex; align-items: center; justify-content: center;
                    flex: 1 1 0; min-width: 0; 
                }
                .gift-pdf-name-cell:not(:last-child), .gift-pdf-label-cell:not(:last-child), .gift-pdf-amount-cell:not(:last-child) {
                    border-right: ${_config.page.borderWidth} solid ${_config.page.borderColor};
                }
                .gift-pdf-name-cell { writing-mode: vertical-rl; text-orientation: upright; color: ${_config.name.color}; font-size: ${_config.name.fontSize}px; font-family: ${_config.name.fontFamily || _config.fontFamily}; letter-spacing: ${_config.name.letterSpacing}; }
                .gift-pdf-label-cell { writing-mode: vertical-rl; text-orientation: upright; color: ${_config.label.color}; font-size: ${_config.label.fontSize}px; font-family: ${_config.label.fontFamily || _config.fontFamily}; font-weight: bold; letter-spacing: ${_config.label.letterSpacing}; padding: 20px 0; }
                .gift-pdf-amount-cell { flex-direction: column; gap: 10px; padding:10px 5px; }
                .gift-pdf-capital-amount { writing-mode: vertical-lr; text-orientation: mixed; color: ${_config.amount.capitalColor}; font-size: ${_config.amount.capitalFontSize}px; font-family: ${_config.amount.capitalFontFamily || _config.fontFamily}; letter-spacing: ${_config.amount.capitalLetterSpacing}; line-height: 1; text-align: center; flex:10; }
                .gift-pdf-small-amount { color: ${_config.amount.smallColor}; font-size: ${_config.amount.smallFontSize}px; font-family: ${_config.fontFamily}; flex:1; }

                .gift-pdf-footer {
                    width: 100%;
                    height: ${_config.footer.height}px;
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    padding-top: 10px; /* 与表格的间距 */
                    box-sizing: border-box;
                    font-family: ${_config.footer.fontFamily || _config.fontFamily};
                    font-size: ${_config.footer.fontSize}px;
                    color: ${_config.footer.color};
                }
                .gift-pdf-footer-summary {
                    font-weight: bold;
                }
            `;
            document.head.appendChild(style);
        }

        // ✨ 修改: DOM生成函数增加页脚的创建逻辑
        function _generateDOM() {
            _cleanup();
            _generateStyles();

            const container = document.createElement('div');
            container.id = TEMP_CONTAINER_ID;
            container.style.position = 'absolute'; container.style.left = '-9999px';

            const totalPages = Math.ceil(_data.length / _config.itemsPerPage) || 1;
            const grandTotal = _data.reduce((sum, item) => sum + (item.amount || 0), 0);

            for (let pageIndex = 0; pageIndex < totalPages; pageIndex++) {
                const pageContainer = document.createElement('div'); pageContainer.className = 'gift-pdf-page';
                const table = document.createElement('div'); table.className = 'gift-pdf-table';
                
                const nameRow = document.createElement('div'); nameRow.className = 'gift-pdf-name-row';
                const labelRow = document.createElement('div'); labelRow.className = 'gift-pdf-label-row';
                const amountRow = document.createElement('div'); amountRow.className = 'gift-pdf-amount-row';
                
                const pageData = _data.slice(pageIndex * _config.itemsPerPage, (pageIndex + 1) * _config.itemsPerPage);
                const pageSubtotal = pageData.reduce((sum, item) => sum + (item.amount || 0), 0);
                
                for (let i = 0; i < _config.itemsPerPage; i++) {
                    const item = pageData[i];
                    const nameCell = document.createElement('div'); nameCell.className = 'gift-pdf-name-cell';
                    if (item) nameCell.textContent = item.name;
                    const labelCell = document.createElement('div'); labelCell.className = 'gift-pdf-label-cell';
                    labelCell.textContent = _config.label.text;
                    const amountCell = document.createElement('div'); amountCell.className = 'gift-pdf-amount-cell';
                    if (item) {
                        const chineseAmount = document.createElement('div'); chineseAmount.className = 'gift-pdf-capital-amount';
                        chineseAmount.textContent = item.chineseAmountText;
                        const smallAmount = document.createElement('div'); smallAmount.className = 'gift-pdf-small-amount';
                        smallAmount.textContent = `¥${item.amount}`;
                        amountCell.appendChild(chineseAmount);
                        amountCell.appendChild(smallAmount);
                    }
                    nameRow.appendChild(nameCell);
                    labelRow.appendChild(labelCell);
                    amountRow.appendChild(amountCell);
                }

                table.appendChild(nameRow);
                table.appendChild(labelRow);
                table.appendChild(amountRow);
                pageContainer.appendChild(table);

                // ✨ 新增: 创建并添加页脚
                if (_config.footer.enabled) {
                    const footer = document.createElement('div'); footer.className = 'gift-pdf-footer';
                    
                    const summary = document.createElement('div'); summary.className = 'gift-pdf-footer-summary';
                    let summaryText = `${_config.footer.subtotalText} ¥${pageSubtotal.toLocaleString()}`;
                    if (pageIndex === totalPages - 1) { // 如果是最后一页
                        summaryText += `  |  ${_config.footer.totalText} ¥${grandTotal.toLocaleString()}`;
                    }
                    summary.textContent = summaryText;

                    const pageNumber = document.createElement('div');
                    const { prefix, divider, suffix } = _config.footer.pageNumberText;
                    pageNumber.textContent = `${prefix} ${pageIndex + 1} ${divider} ${totalPages} ${suffix}`;
                    
                    footer.appendChild(summary);
                    footer.appendChild(pageNumber);
                    pageContainer.appendChild(footer);
                }
                container.appendChild(pageContainer);
            }
            document.body.appendChild(container);
            return container;
        }

        function _autoFitText(container) {
            if (!_config.amount.enableAutoFit) return;
            const amountElements = container.querySelectorAll('.gift-pdf-capital-amount');
            amountElements.forEach(el => {
                let currentFontSize = _config.amount.capitalFontSize;
                while (el.scrollHeight > el.clientHeight && currentFontSize > _config.amount.minCapitalFontSize) {
                    currentFontSize--;
                    el.style.fontSize = currentFontSize + 'px';
                }
            });
        }
        
        async function _createPdf() {
            if (!_data || _data.length === 0) { alert("没有数据可供生成。"); return null; }
            _showLoader();
            try {
                const container = _generateDOM();
                _autoFitText(container);
                const { jsPDF } = window.jspdf;
                const pdf = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
                const pages = container.querySelectorAll('.gift-pdf-page');
                for (let i = 0; i < pages.length; i++) {
                    if (i > 0) pdf.addPage();
                    const canvas = await html2canvas(pages[i], { scale: 2, useCORS: true });
                    pdf.addImage(canvas.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, 297, 210);
                }
                return pdf;
            } catch (error) {
                console.error("生成PDF时发生错误:", error);
                alert("生成PDF失败，详情请查看控制台。");
                return null;
            } finally {
                _hideLoader();
                _cleanup();
            }
        }
        
        // --- 公共API (保持不变) ---
        return {
            configure: function(options) {
                for (const key in options) {
                    if (options.hasOwnProperty(key)) {
                        if (typeof options[key] === 'object' && _config[key] && typeof _config[key] === 'object') {
                            _config[key] = { ..._config[key], ...options[key] };
                        } else {
                            _config[key] = options[key];
                        }
                    }
                }
                return this;
            },
            setData: function(dataArray) { if(Array.isArray(dataArray)) { _data = dataArray; } return this; },
            preview: async function() { const pdf = await _createPdf(); return pdf ? pdf.output('bloburl') : null; },
            download: async function() { const pdf = await _createPdf(); if (pdf) { pdf.save('礼单.pdf'); } }
        };
    }

    return { getInstance: function() { if (!instance) { instance = createInstance(); } return instance; } };
})();