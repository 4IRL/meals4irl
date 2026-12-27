import { ChangeEvent, useState } from "react";
import reactCSS from 'reactcss'
import { CirclePicker, ColorResult } from 'react-color'
// https://casesandberg.github.io/react-color/#usage-install


type ColorPickerProps = {
    onChangeComplete?: (color: ColorResult, event: ChangeEvent<HTMLInputElement>) => void;
    pickerOn: boolean;
    color: string | undefined;
};

const ColorPicker = ({ onChangeComplete, color, pickerOn }: ColorPickerProps) => {
    const [showColorPicker, setShowColorPicker] = useState<boolean>(false);
    // const [selectedColor, setSelectedColor] = useState<string | undefined>(color);


    const handleClick = () => {
        if (pickerOn) {
            setShowColorPicker(!showColorPicker)
        }
        // setSelectedColor(color ?? '')
    };

    const handleClose = () => {
        setShowColorPicker(false)
    };

    const styles: { [key: string]: React.CSSProperties } = reactCSS({
        'default': {
            color: {
                width: '28px',
                height: '28px',
                borderRadius: '14px',
                background: `${color}`,
            },
            swatch: {
                padding: '2px',
                background: '#fff',
                borderRadius: '16px',
                boxShadow: '0 0 0 1px rgba(0,0,0,.1)',
                display: 'inline-block',
                cursor: 'pointer',
            },
            popover: {
                position: 'absolute',
                zIndex: '2',
                padding: '14px',
                borderRadius: '8px',
                border: '1px solid #4b5563', // gray-600
                background: '#1f2937', // gray-800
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
            <div
                style={styles.swatch}
                onClick={handleClick}
            >
                <div style={styles.color} />
            </div>
            {showColorPicker &&
                <div style={styles.popover}>
                    <div style={styles.cover} onClick={handleClose} />
                    <CirclePicker
                        color={color}
                        onChange={() => setShowColorPicker(false)}
                        onChangeComplete={onChangeComplete}
                    />
                </div>}

        </div>
    )
}

export default ColorPicker