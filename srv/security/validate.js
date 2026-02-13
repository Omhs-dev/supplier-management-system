// backend/srv/security/validate.js
const MAX = {
	supplierName: 100,
	goodsName: 100,
	unit: 20,
	fileName: 200,
	mediaType: 100,
	items: 50,
	pdfBytes: 3 * 1024 * 1024
};

function trimToNull(value) {
	if (value === undefined || value === null) return null;
	const s = String(value).trim();
	return s.length ? s : null;
}

function collapseSpaces(value) {
	const s = trimToNull(value);
	return s ? s.replace(/\s+/g, " ") : null;
}

function rejectHtmlLike(value, field) {
	if (value && (value.includes("<") || value.includes(">"))) {
		throw badRequest(`${field} must not contain '<' or '>'`);
	}
}

function assertMaxLen(value, max, field) {
	if (value && value.length > max) throw badRequest(`${field} too long (max ${max})`);
}

function assertPlainText(value, max, field) {
	const s = collapseSpaces(value);
	if (!s) throw badRequest(`${field} is required`);
	rejectHtmlLike(s, field);
	assertMaxLen(s, max, field);
	// optional: block control chars
	if (/[\u0000-\u001F\u007F]/.test(s)) throw badRequest(`${field} contains invalid characters`);
	return s;
}

function assertEmail(value, field = "supplierEmail") {
	const s = trimToNull(value);
	if (!s) throw badRequest(`${field} is required`);
	if (s.length > 254) throw badRequest(`${field} too long`);
	if (s.includes("\n") || s.includes("\r")) throw badRequest(`${field} invalid`);
	// conservative email pattern (good enough for validation gate)
	const ok = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
	if (!ok) throw badRequest(`${field} invalid email`);
	const normalized = s.toLowerCase();
	const domain = normalized.split("@")[1] || "";
	const blockedDomains = new Set([
		"example.com",
		"example.org",
		"example.net",
		"test",
		"invalid",
		"localhost"
	]);
	if (blockedDomains.has(domain)) {
		throw badRequest(`${field} uses a non-deliverable domain`);
	}
	return normalized;
}

function assertAccessCode(value, field = "accessCode") {
	const s = trimToNull(value);
	if (!s) throw badRequest(`${field} is required`);
	if (!/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{6}$/.test(s)) {
		throw badRequest(`${field} must be 6 chars (A-Z/2-9, no O/0/I/1)`);
	}
	return s;
}

function escapeHtml(value) {
	const s = value ?? "";
	return String(s)
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

function isReadableStream(value) {
	return !!(value && typeof value.pipe === "function" && typeof value.on === "function");
}

function readStreamToBuffer(stream, maxBytes) {
	return new Promise((resolve, reject) => {
		const chunks = [];
		let total = 0;

		stream.on("data", (chunk) => {
			const part = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
			total += part.length;
			if (total > maxBytes) {
				reject(badRequest(`PDF too large (max ${Math.floor(maxBytes / (1024 * 1024))}MB)`));
				if (typeof stream.destroy === "function") stream.destroy();
				return;
			}
			chunks.push(part);
		});

		stream.on("end", () => resolve(Buffer.concat(chunks)));
		stream.on("error", () => reject(badRequest("Failed to read uploaded file content")));
	});
}

async function assertPdfUpload({ fileName, mediaType, contentBase64 }) {
	const name = trimToNull(fileName);
	const type = trimToNull(mediaType);
	const rawContent = contentBase64;
	let b64 = null;
	let buffer = null;

	if (rawContent === undefined || rawContent === null || rawContent === "") {
		return { fileName: null, mediaType: null, buffer: null, base64: null };
	}

	if (!name) throw badRequest("fileName is required when content is provided");
	if (!/\.pdf$/i.test(name)) throw badRequest("fileName must end with .pdf");
	if (name.includes("\\") || name.includes("/") || name.includes("..")) throw badRequest("fileName invalid");

	if (!type) throw badRequest("mediaType is required when content is provided");
	if (type !== "application/pdf") throw badRequest("Only application/pdf is allowed");

	if (Buffer.isBuffer(rawContent)) {
		buffer = rawContent;
	} else if (rawContent instanceof Uint8Array) {
		buffer = Buffer.from(rawContent);
	} else if (isReadableStream(rawContent)) {
		buffer = await readStreamToBuffer(rawContent, MAX.pdfBytes);
	} else if (typeof rawContent === "object" && rawContent.type === "Buffer" && Array.isArray(rawContent.data)) {
		buffer = Buffer.from(rawContent.data);
	} else {
		b64 = trimToNull(rawContent);
		if (!b64) throw badRequest("content is empty");

		// Clean up base64 string: remove data URI prefix and whitespace
		if (/^data:/i.test(b64)) {
			const comma = b64.indexOf(",");
			if (comma !== -1) b64 = b64.slice(comma + 1);
		}
		b64 = b64.replace(/\s/g, "");
		buffer = Buffer.from(b64, "base64");
	}

	if (buffer.length === 0) throw badRequest("content is empty");
	if (buffer.length > MAX.pdfBytes) throw badRequest("PDF too large (max 3MB)");

	if (!b64) {
		b64 = buffer.toString("base64");
	}

	// PDF magic bytes: "%PDF"
	// if (!(buffer[0] === 0x25 && buffer[1] === 0x50 && buffer[2] === 0x44 && buffer[3] === 0x46)) {
	// 	throw badRequest("File content is not a valid PDF");
	// }

	return { fileName: name, mediaType: type, buffer, base64: b64 };
}

function validateItems(items) {
	if (!Array.isArray(items)) throw badRequest("items must be an array");
	if (items.length < 1) throw badRequest("items must not be empty");
	if (items.length > MAX.items) throw badRequest(`too many items (max ${MAX.items})`);

	return items.map((it, idx) => {
		const goodsName = assertPlainText(it.goodsName, MAX.goodsName, `items[${idx}].goodsName`);
		const unit = assertPlainText(it.unit, MAX.unit, `items[${idx}].unit`);
		const qty = Number(it.quantity);
		if (!Number.isInteger(qty) || qty < 1 || qty > 1_000_000) {
			throw badRequest(`items[${idx}].quantity invalid`);
		}
		return { goodsName, unit, quantity: qty };
	});
}

function badRequest(message) {
	const e = new Error(message);
	e.statusCode = 400;
	return e;
}

module.exports = {
	MAX,
	trimToNull,
	collapseSpaces,
	assertPlainText,
	assertEmail,
	assertAccessCode,
	escapeHtml,
	assertPdfUpload,
	validateItems,
	badRequest
};
