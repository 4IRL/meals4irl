import { ChangeEvent, useState } from "react";
import reactCSS from 'reactcss'
import { CirclePicker, ColorChangeHandler, ColorResult, SketchPicker } from 'react-color'
// https://casesandberg.github.io/react-color/#usage-install


type ColorPickerProps = {
    onChangeComplete: (show: boolean) => void;
};

const ColorPicker = ({ onChangeComplete }: ColorPickerProps) => {
    const [showColorPicker, setShowColorPicker] = useState<boolean>(false);
    const [color, setColor] = useState({
        r: 241,
        g: 112,
        b: 19,
        a: 1
    });

    const handleClick = () => {
        setShowColorPicker(!showColorPicker)
    };

    const handleClose = () => {
        setShowColorPicker(false)
    };

    const handleChangeComplete: ColorChangeHandler = (color: ColorResult, event: ChangeEvent<HTMLInputElement>) => {
        const c = color.rgb;
        setColor({
            r: c.r,
            g: c.g,
            b: c.b,
            a: c.a ?? 1
        });
    };

    const styles: { [key: string]: React.CSSProperties } = reactCSS({
        'default': {
            color: {
                width: '36px',
                height: '14px',
                borderRadius: '2px',
                background: `rgba(${color.r}, ${color.g}, ${color.b}, ${color.a})`,
            },
            swatch: {
                padding: '5px',
                background: '#fff',
                borderRadius: '1px',
                boxShadow: '0 0 0 1px rgba(0,0,0,.1)',
                display: 'inline-block',
                cursor: 'pointer',
            },
            popover: {
                position: 'absolute',
                zIndex: '2',
            },
            cover: {
                position: 'fixed',
                top: '0px',
                right: '0px',
                bottom: '0px',
                left: '0px',
            },
        },
    });

    return (
        <div>
            <div style={styles.swatch} onClick={handleClick}>
                <div style={styles.color} />
            </div>
            {showColorPicker &&
                <div style={styles.popover}>
                    <div style={styles.cover} onClick={handleClose} />
                    <CirclePicker color={color} onChangeComplete={handleChangeComplete} />
                </div>}

        </div>
    )
}

export default ColorPicker