import { describe, expect, it } from 'vitest';

import { webAddress } from '@/lib/webAddress';

describe('webAddress', () => {
    it.each([
        ['https://cook.example/pie?size=2#steps', 'https://cook.example/pie?size=2#steps'],
        ['  http://cook.example\n', 'http://cook.example'],
        ['HTTPS://Cook.example/Pie', 'HTTPS://Cook.example/Pie'],
        ['cook.example/pie', 'https://cook.example/pie'],
        ['www.cook.example', 'https://www.cook.example'],
        ['bäcker.example/brot', 'https://bäcker.example/brot'],
        // Not readable, but the backend says so better than the text parser would.
        ['ftp://cook.example/pie', 'ftp://cook.example/pie'],
        ['http://192.168.1.1/', 'http://192.168.1.1/'],
    ])('reads %j as an address', (text, address) => {
        expect(webAddress(text)).toBe(address);
    });

    it.each([
        '', 'Soup', 'Soup.', '1.5', 'e.g.', 'Pie\nhttps://cook.example/pie', 'Pie https://cook.example/pie',
        'https://cook.example/pie\n\nIngredients\n1 egg', 'https://a.example https://b.example',
    ])('leaves %j to the text parser', text => {
        expect(webAddress(text)).toBeNull();
    });
});
