const saveFile = require("../imageUploader");
const uploadCoudinary = require("../uploadCloudinary");

const bodyParser = async (request, filepathPrefix) => {
    const fields = {};
    const parts = request.parts();

    for await (const part of parts) {
        const value =
            part.type === 'file'
                ? await uploadCoudinary(part)
                : part.value;

        const indexedMatch = part.fieldname.match(/^([^[]+)\[(\d+)\]$/);
        if (indexedMatch) {
            const [, key, idx] = indexedMatch;
            if (!Array.isArray(fields[key])) fields[key] = [];
            fields[key][Number(idx)] = value;
        } else if (part.fieldname.endsWith('[]')) {
            const key = part.fieldname.slice(0, -2);
            if (!Array.isArray(fields[key])) fields[key] = [];
            fields[key].push(value);
        } else {
            fields[part.fieldname] = value;
        }
    }

    for (const key of Object.keys(fields)) {
        if (Array.isArray(fields[key])) {
            fields[key] = fields[key].filter((v) => v !== undefined);
        }
    }

    return fields;
};

module.exports = bodyParser;